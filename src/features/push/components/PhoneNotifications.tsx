"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui";
import { useLanguage, useT } from "@/features/resident-home/i18n/client";

import { notificationsAreOn, turnOffNotifications, turnOnNotifications } from "../actions";

type State = "checking" | "unsupported" | "iphone" | "off" | "on" | "blocked";

const supported = () =>
  "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** An iPhone allows notifications only from a page kept on the Home Screen. */
const isIphone = () =>
  /iPhone|iPad/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const text = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}

async function currentSubscription() {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}

async function subscribe(publicKey: string) {
  await navigator.serviceWorker.register("/sw.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) };
  try {
    return await pushManager.subscribe(options);
  } catch (error) {
    // Subscribed before with a key this app no longer uses.
    const old = await pushManager.getSubscription();
    if (!old) throw error;
    await old.unsubscribe();
    return pushManager.subscribe(options);
  }
}

/** Turns free notifications on or off for this phone. */
export function PhoneNotifications({
  publicKey,
  token = null,
  description,
}: {
  publicKey: string;
  /** The resident's page. Left out for someone who is signed in. */
  token?: string | null;
  description: string;
}) {
  const t = useT();
  const language = useLanguage();
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const savedLanguage = useRef(language);

  useEffect(() => {
    let left = false;
    async function check(): Promise<State> {
      if (!supported()) return isIphone() ? "iphone" : "unsupported";
      if (Notification.permission === "denied") return "blocked";
      const subscription = await currentSubscription();
      return subscription && (await notificationsAreOn(token, subscription.endpoint))
        ? "on"
        : "off";
    }
    check()
      .catch((): State => "off")
      .then((next) => {
        if (!left) setState(next);
      });
    return () => {
      left = true;
    };
  }, [token]);

  // Notifications follow the language of the page.
  useEffect(() => {
    if (state !== "on" || savedLanguage.current === language) return;
    savedLanguage.current = language;
    currentSubscription()
      .then((subscription) => subscription && turnOnNotifications(token, subscription.toJSON()))
      .catch(() => undefined);
  }, [language, state, token]);

  async function change(work: () => Promise<State | null>) {
    setBusy(true);
    setFailed(false);
    const next = await work().catch(() => null);
    if (next) setState(next);
    else setFailed(true);
    setBusy(false);
  }

  const turnOn = () =>
    change(async () => {
      // Asked first, straight from the tap: some browsers insist on that.
      const permission = await Notification.requestPermission();
      if (permission === "denied") return "blocked";
      if (permission !== "granted") return "off";
      const subscription = await subscribe(publicKey);
      savedLanguage.current = language;
      return (await turnOnNotifications(token, subscription.toJSON())) ? "on" : null;
    });

  const turnOff = () =>
    change(async () => {
      const subscription = await currentSubscription();
      if (!subscription) return "off";
      if (!(await turnOffNotifications(token, subscription.endpoint))) return null;
      await subscription.unsubscribe();
      return "off";
    });

  if (state === "checking" || state === "unsupported") return null;
  return (
    <section aria-labelledby="notifications-heading" className="panel space-y-3 p-5">
      <h2 id="notifications-heading" className="text-base font-semibold text-slate-900">
        {t("Phone notifications")}
      </h2>
      <p className="text-sm text-slate-600">{t(description)}</p>
      {state === "iphone" && (
        <p className="text-sm text-slate-800">
          {t(
            "On an iPhone, first add this page to your Home Screen: tap Share, then Add to Home Screen. Open it from there to turn on notifications.",
          )}
        </p>
      )}
      {state === "blocked" && (
        <p className="text-sm text-slate-800">
          {t(
            "Your browser is blocking notifications. Allow them for this site in its settings, then open this page again.",
          )}
        </p>
      )}
      <div role="status" className="space-y-3 text-sm empty:hidden">
        {state === "on" && (
          <p className="font-medium text-brand-700">{t("Notifications are on for this phone.")}</p>
        )}
        {failed && <p className="text-red-700">{t("That did not work. Try again.")}</p>}
      </div>
      {state === "off" && (
        <Button onClick={turnOn} disabled={busy}>
          {/* The first time, a browser can take many seconds. */}
          {busy ? t("Please wait") : t("Turn on notifications")}
        </Button>
      )}
      {state === "on" && (
        <Button variant="secondary" onClick={turnOff} disabled={busy}>
          {busy ? t("Please wait") : t("Turn off notifications")}
        </Button>
      )}
    </section>
  );
}
