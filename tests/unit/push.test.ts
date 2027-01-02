import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import { beforeEach, describe, expect, it, vi } from "vitest";
import { WebPushError } from "web-push";

import { isPushEndpoint } from "@/features/push/hosts";
import {
  notifyMassMessage,
  notifyMembers,
  notifyResidents,
  sendRentReminders,
} from "@/features/push/send";

const { sendNotification, rpc } = vi.hoisted(() => ({ sendNotification: vi.fn(), rpc: vi.fn() }));
vi.mock("web-push", async (original) => ({
  ...(await original<typeof import("web-push")>()),
  sendNotification,
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc }) }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

const FCM = "https://fcm.googleapis.com/fcm/send/";
const target = (id: string, extra = {}) => ({
  id,
  endpoint: `${FCM}${id}`,
  p256dh: "key",
  auth: "auth",
  language: "en",
  hostel_name: "Sunrise PG",
  token: "a".repeat(48),
  ...extra,
});
const sent = () => sendNotification.mock.calls.map(([, body]) => JSON.parse(body as string));

beforeEach(() => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "public");
  vi.stubEnv("VAPID_PRIVATE_KEY", "private");
  sendNotification.mockReset().mockResolvedValue({});
  rpc.mockReset();
});

describe("where notifications may be sent", () => {
  it("is only the browsers' own push services, over https", () => {
    for (const good of [
      `${FCM}abc`,
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/abc",
      "https://wns2-pn1p.notify.windows.com/w/?token=abc",
    ]) {
      expect(isPushEndpoint(good), good).toBe(true);
    }
    for (const bad of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com:8443/abc",
      "https://fcm.googleapis.com@evil.example/abc",
      "https://fcm.googleapis.com.evil.example/abc",
      "https://evilpush.apple.com/abc",
      "https://169.254.169.254/latest",
      "http://localhost:54321",
      "not a url",
    ]) {
      expect(isPushEndpoint(bad), bad).toBe(false);
    }
  });
});

describe("sending", () => {
  it("writes to each resident in their language, with a link to the right page", async () => {
    rpc.mockResolvedValue({ data: [target("1"), target("2", { language: "hi" })], error: null });
    await notifyResidents("h1", "notice");
    expect(sent()).toEqual([
      {
        title: "Sunrise PG",
        body: "New notice",
        url: `/home/${"a".repeat(48)}?view=notices`,
        tag: "notice",
      },
      expect.objectContaining({ body: "नई सूचना" }),
    ]);
  });

  it("asks for the owner alone when a message is private", async () => {
    rpc.mockResolvedValue({ data: [target("1", { token: null })], error: null });
    await notifyMembers("h1", "private_message");
    expect(rpc).toHaveBeenCalledWith("push_members", { p_hostel_id: "h1", p_owner_only: true });
    expect(sent()[0]).toMatchObject({
      body: "New private message",
      url: "/open?hostel=h1&to=/inbox",
    });
  });

  it("forgets phones that are gone, keeps the rest, and never throws", async () => {
    const refused = (status: number) => new WebPushError("no", status, {}, "", FCM);
    rpc.mockResolvedValue({
      data: [
        target("gone"),
        target("busy"),
        target("fine"),
        target("elsewhere", { endpoint: "https://evil.example/x" }),
      ],
      error: null,
    });
    sendNotification
      .mockRejectedValueOnce(refused(410))
      .mockRejectedValueOnce(refused(503))
      .mockResolvedValueOnce({});
    await expect(notifyResidents("h1", "notice")).resolves.toBeUndefined();
    expect(sendNotification).toHaveBeenCalledTimes(3);
    const forgotten = rpc.mock.calls.find(([name]) => name === "push_forget")![1].p_ids;
    expect(forgotten.toSorted()).toEqual(["elsewhere", "gone"]);

    rpc.mockResolvedValue({ data: null, error: { message: "database down" } });
    await expect(notifyResidents("h1", "notice")).resolves.toBeUndefined();
  });

  it("sends 20 at a time", async () => {
    let open = 0;
    let most = 0;
    sendNotification.mockImplementation(async () => {
      most = Math.max(most, ++open);
      await new Promise((resolve) => setTimeout(resolve, 1));
      open -= 1;
    });
    rpc.mockResolvedValue({
      data: Array.from({ length: 45 }, (_, i) => target(String(i))),
      error: null,
    });
    await notifyResidents("h1", "notice");
    expect(sendNotification).toHaveBeenCalledTimes(45);
    expect(most).toBe(20);
  });

  it("words each rent reminder for its day", async () => {
    rpc.mockResolvedValue({
      data: [3, 0, -3].map((days) => target(String(days), { due_in: days })),
      error: null,
    });
    await expect(sendRentReminders()).resolves.toBe(3);
    expect(
      sent()
        .map(({ body }) => body)
        .toSorted(),
    ).toEqual(["Reminder about your rent", "Your rent is due in 3 days", "Your rent is due today"]);
  });

  it("keeps who was reached by a message to many, and who was not", async () => {
    rpc.mockResolvedValue({
      data: [
        target("a1", { resident_id: "asha" }),
        target("a2", { resident_id: "asha" }),
        target("b1", { resident_id: "bala" }),
      ],
      error: null,
    });
    // One of Asha's two phones is enough; Bala's only one is busy.
    sendNotification
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new WebPushError("no", 503, {}, "", FCM))
      .mockRejectedValueOnce(new WebPushError("no", 503, {}, "", FCM));
    await notifyMassMessage("m1");
    expect(sent()[0]).toMatchObject({ body: "New message" });
    expect(rpc).toHaveBeenCalledWith("mass_message_push_done", {
      p_message_id: "m1",
      p_reached: ["asha"],
    });
  });

  it("does nothing at all without keys", async () => {
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    await notifyResidents("h1", "notice");
    await expect(sendRentReminders()).resolves.toBe(0);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("the service worker", () => {
  const code = readFileSync("public/sw.js", "utf8");

  function start(windows: { url: string; navigate: () => Promise<unknown> }[] = []) {
    const handlers: Record<string, (event: unknown) => void> = {};
    const showNotification = vi.fn().mockResolvedValue(undefined);
    const openWindow = vi.fn().mockResolvedValue(null);
    runInNewContext(code, {
      URL,
      self: {
        addEventListener: (name: string, handler: () => void) => (handlers[name] = handler),
        location: { origin: "https://app.example" },
        registration: { showNotification },
        clients: { matchAll: async () => windows, openWindow },
      },
    });
    const fire = async (name: string, event: object) => {
      let work: unknown;
      handlers[name]({ ...event, waitUntil: (promise: unknown) => (work = promise) });
      await work;
    };
    return { handlers, fire, showNotification, openWindow };
  }
  const tap = (url: string) => ({ notification: { close: vi.fn(), data: { url } } });

  it("shows what was sent, and something even when it cannot be read", async () => {
    const { fire, showNotification } = start();
    await fire("push", { data: { json: () => ({ title: "PG", body: "New notice", url: "/x" }) } });
    expect(showNotification).toHaveBeenCalledWith(
      "PG",
      expect.objectContaining({ body: "New notice", data: { url: "/x" } }),
    );
    await fire("push", {
      data: {
        json: () => {
          throw new Error("not JSON");
        },
      },
    });
    expect(showNotification).toHaveBeenLastCalledWith("Hostel ERP", expect.anything());
  });

  it("opens the page, reuses one that is open, and never leaves this site", async () => {
    const closed = start();
    await closed.fire("notificationclick", tap("/home/abc?view=rent"));
    expect(closed.openWindow).toHaveBeenCalledWith("https://app.example/home/abc?view=rent");

    const focus = vi.fn();
    const navigate = vi.fn().mockResolvedValue({ focus });
    const open = start([{ url: "https://app.example/home/abc", navigate }]);
    await open.fire("notificationclick", tap("/home/abc?view=rent"));
    expect(navigate).toHaveBeenCalledWith("https://app.example/home/abc?view=rent");
    expect(focus).toHaveBeenCalled();
    expect(open.openWindow).not.toHaveBeenCalled();

    // The owner's go through a stop that picks the hostel.
    const inbox = start([{ url: "https://app.example/inbox", navigate }]);
    await inbox.fire("notificationclick", tap("/open?hostel=h1&to=/inbox"));
    expect(navigate).toHaveBeenLastCalledWith("https://app.example/open?hostel=h1&to=/inbox");
    expect(inbox.openWindow).not.toHaveBeenCalled();

    const outside = start();
    await outside.fire("notificationclick", tap("https://evil.example/"));
    expect(outside.openWindow).not.toHaveBeenCalled();
  });

  it("keeps no copy of any page", () => {
    expect(start().handlers).not.toHaveProperty("fetch");
    expect(code).not.toMatch(/caches|indexedDB/);
  });
});
