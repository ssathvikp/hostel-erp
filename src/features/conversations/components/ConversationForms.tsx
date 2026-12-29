"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";

import { Alert, Button, Input, Modal, Textarea } from "@/components/ui";
import { tError } from "@/features/resident-home/i18n";
import { useT } from "@/features/resident-home/i18n/client";
import { shrinkInputFiles } from "@/lib/images/shrink";
import { initialFormState } from "@/lib/validation/result";

import { finishThread, markRead, resetPin, sendToResident } from "../actions";
import { choosePin, enterPin, sendFromHome } from "../home-actions";
import { MESSAGE_MAX_LENGTH, type Audience } from "../options";

const REFRESH_MS = 30_000;

/** A refresh can replace the form, for example when a PIN session has ended. */
const isWriting = () =>
  [
    ...document.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>(
      "main textarea, main input[type=file]",
    ),
  ].some((field) => field.value !== "");

/**
 * Brings in new messages while the conversation is open and on screen, but
 * never while something is being written.
 */
export function KeepFresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && !isWriting()) router.refresh();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}

/** Marks what is on screen as read, again for each new message. */
export function MarkRead({ threadId, latest }: { threadId: string; latest: string }) {
  useEffect(() => {
    void markRead(threadId);
  }, [threadId, latest]);
  return null;
}

/** The hostel writes to a resident. */
export function SendForm({
  residentId,
  audience,
  first,
}: {
  residentId: string;
  audience: Audience;
  first: boolean;
}) {
  const [state, action, pending] = useActionState(sendToResident, initialFormState);
  return (
    <form key={state.id} action={action} noValidate className="space-y-3">
      <input type="hidden" name="resident_id" value={residentId} />
      <input type="hidden" name="audience" value={audience} />
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      <Textarea
        id="body"
        name="body"
        label={first ? "Message" : "Reply"}
        required
        rows={3}
        maxLength={MESSAGE_MAX_LENGTH}
        defaultValue={state.values?.body ?? ""}
        error={state.fieldErrors.body?.[0]}
      />
      <Input
        id="photo"
        name="photo"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        label="Photo (optional)"
        onChange={(event) => void shrinkInputFiles(event.currentTarget)}
        error={state.fieldErrors.photo?.[0]}
      />
      <Button type="submit" loading={pending}>
        {first ? "Send message" : "Send reply"}
      </Button>
    </form>
  );
}

export function FinishForm({ threadId }: { threadId: string }) {
  const [state, action, pending] = useActionState(finishThread, initialFormState);
  return (
    <form action={action}>
      <input type="hidden" name="thread_id" value={threadId} />
      <Button type="submit" variant="secondary" loading={pending}>
        Mark as finished
      </Button>
      {state.formError && <p className="mt-1 text-sm text-red-700">{state.formError}</p>}
    </form>
  );
}

/** The owner removes a forgotten PIN. */
export function ResetPinForm({
  residentId,
  residentName,
}: {
  residentId: string;
  residentName: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(resetPin, initialFormState);
  return (
    <div className="space-y-2">
      <Button variant="secondary" onClick={() => setOpen(true)}>
        They forgot their PIN
      </Button>
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Remove ${residentName}'s PIN`}
        description="Do this only when they ask you themselves. They choose a new PIN on their page. Earlier private messages stay with you but no longer show on their page."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Keep the PIN
            </Button>
            <Button
              type="submit"
              form="reset-resident-pin"
              loading={pending}
              onClick={() => setTimeout(() => setOpen(false), 0)}
            >
              Remove the PIN
            </Button>
          </>
        }
      >
        <form id="reset-resident-pin" action={action}>
          <input type="hidden" name="resident_id" value={residentId} />
        </form>
      </Modal>
    </div>
  );
}

/** The resident writes to the office or the owner. */
export function HomeSendForm({ token, audience }: { token: string; audience: Audience }) {
  const t = useT();
  const [state, action, pending] = useActionState(sendFromHome, initialFormState);
  return (
    <form key={state.id} action={action} noValidate className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="audience" value={audience} />
      {state.formError && <Alert tone="error">{t(state.formError)}</Alert>}
      {state.status === "success" && <Alert tone="success">{t(state.message ?? "")}</Alert>}
      <Textarea
        id="body"
        name="body"
        label={t("Your message")}
        required
        rows={3}
        maxLength={MESSAGE_MAX_LENGTH}
        defaultValue={state.values?.body ?? ""}
        error={tError(t, state.fieldErrors.body?.[0])}
      />
      <Input
        id="photo"
        name="photo"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        label={t("Photo (optional)")}
        onChange={(event) => void shrinkInputFiles(event.currentTarget)}
        error={tError(t, state.fieldErrors.photo?.[0])}
      />
      <Button type="submit" className="w-full" loading={pending}>
        {t("Send message")}
      </Button>
    </form>
  );
}

/** Opens the resident's messages to the owner, or sets the PIN that will. */
export function PinForm({ token, isSet }: { token: string; isSet: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(isSet ? enterPin : choosePin, initialFormState);
  return (
    <form key={state.id} action={action} noValidate className="space-y-4">
      <input type="hidden" name="token" value={token} />
      {state.formError && <Alert tone="error">{t(state.formError)}</Alert>}
      <Input
        id="pin"
        name="pin"
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={4}
        required
        label={isSet ? t("Your 4-digit PIN") : t("Choose a 4-digit PIN")}
        hint={
          isSet
            ? t("Forgot it? Ask the owner to remove it, then choose a new one.")
            : t("You will need it each time you open these messages. Do not tell anyone.")
        }
        error={tError(t, state.fieldErrors.pin?.[0])}
      />
      <Button type="submit" className="w-full" loading={pending}>
        {isSet ? t("Open messages") : t("Set PIN")}
      </Button>
    </form>
  );
}
