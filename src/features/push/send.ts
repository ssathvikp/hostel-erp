import "server-only";

import { createHash } from "node:crypto";

import { sendNotification, WebPushError } from "web-push";

import { isLanguage, translator } from "@/features/resident-home/i18n";
import { dictionaryFor } from "@/features/resident-home/i18n/server";
import { describeError, logger } from "@/lib/logger";
import { createAdminClient } from "@/lib/supabase/admin";

import { pushKeys } from "./config";
import { isPushEndpoint } from "./hosts";
import {
  MEMBER_NOTIFICATIONS,
  RESIDENT_NOTIFICATIONS,
  type MemberNotification,
  type ResidentNotification,
} from "./messages";

/**
 * Sends free phone notifications. Call these inside `after()`: they never
 * throw, so a phone that cannot be reached never undoes what was saved.
 */
const AT_ONCE = 20;
const TIMEOUT_MS = 10_000;
const DAY_SECONDS = 24 * 60 * 60;

interface Target {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  language: string;
  hostel_name: string;
  token: string | null;
}
interface Message {
  title: string;
  body: string;
  url: string;
  tag: string;
}

/** Returns the ids that a push service took. That is not proof anyone saw it. */
async function send<T extends Target>(targets: readonly T[], message: (target: T) => Message) {
  const keys = pushKeys();
  const taken = new Set<string>();
  if (!keys || targets.length === 0) return taken;
  const gone: string[] = [];
  let failed = 0;
  for (let start = 0; start < targets.length; start += AT_ONCE) {
    await Promise.all(
      targets.slice(start, start + AT_ONCE).map(async (target) => {
        if (!isPushEndpoint(target.endpoint)) return void gone.push(target.id);
        try {
          await sendNotification(
            { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
            JSON.stringify(message(target)),
            { vapidDetails: keys, TTL: DAY_SECONDS, timeout: TIMEOUT_MS },
          );
          taken.add(target.id);
        } catch (error) {
          // The browser was removed, or notifications were turned off in it.
          if (error instanceof WebPushError && [404, 410].includes(error.statusCode)) {
            gone.push(target.id);
          } else {
            failed += 1;
          }
        }
      }),
    );
  }
  if (gone.length > 0) await createAdminClient().rpc("push_forget", { p_ids: gone });
  // Never the address: it is the key to that phone.
  if (failed > 0) logger.warn("Some notifications were not sent", { failed, of: targets.length });
  return taken;
}

const toResident = (kind: ResidentNotification) => (target: Target) => {
  const language = isLanguage(target.language) ? target.language : "en";
  const { text, view } = RESIDENT_NOTIFICATIONS[kind];
  return {
    title: target.hostel_name,
    body: translator(dictionaryFor(language))(text),
    url: `/home/${target.token}?view=${view}`,
    tag: kind,
  };
};

async function quietly(work: () => Promise<void>) {
  if (!pushKeys()) return;
  try {
    await work();
  } catch (error) {
    logger.error("Notifications failed", { error: describeError(error) });
  }
}

/** One resident, or everyone staying in the hostel. */
export const notifyResidents = (
  hostelId: string,
  kind: ResidentNotification,
  residentId?: string,
) =>
  quietly(async () => {
    const { data, error } = await createAdminClient().rpc("push_residents", {
      p_hostel_id: hostelId,
      p_resident_id: residentId,
    });
    if (error) throw error;
    await send(data, toResident(kind));
  });

/** Everyone a mass message was put on the page of, and who was reached. */
export const notifyMassMessage = (messageId: string) =>
  quietly(async () => {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("mass_message_push_start", {
      p_message_id: messageId,
    });
    if (error) throw error;
    if (data.length === 0) return;
    const taken = await send(data, toResident("message"));
    const reached = data.filter((target) => taken.has(target.id));
    const done = await admin.rpc("mass_message_push_done", {
      p_message_id: messageId,
      p_reached: [...new Set(reached.map((target) => target.resident_id))],
    });
    if (done.error) throw done.error;
  });

/** The owner and the staff. A private message reaches the owner alone. */
export const notifyMembers = (hostelId: string, kind: MemberNotification) =>
  quietly(async () => {
    const { data, error } = await createAdminClient().rpc("push_members", {
      p_hostel_id: hostelId,
      p_owner_only: kind === "private_message",
    });
    if (error) throw error;
    const { text, path } = MEMBER_NOTIFICATIONS[kind];
    await send(data, (target) => ({
      title: target.hostel_name,
      body: text,
      url: `/open?hostel=${hostelId}&to=${path}`,
      tag: `${kind}:${hostelId}`,
    }));
  });

/** "Is it fixed?", to the resident a complaint is about, if there is one. */
export const notifyComplaintResolved = (complaintId: string) =>
  quietly(async () => {
    const { data, error } = await createAdminClient()
      .from("complaints")
      .select("hostel_id, resident_id, status")
      .eq("id", complaintId)
      .maybeSingle();
    if (error) throw error;
    if (data?.resident_id && data.status === "resolved") {
      await notifyResidents(data.hostel_id, "complaint_resolved", data.resident_id);
    }
  });

/** The same, when the worker marks the job done from their link. */
export const notifyJobDone = (jobToken: string) =>
  quietly(async () => {
    const { data, error } = await createAdminClient()
      .from("complaint_job_links")
      .select("complaint_id")
      .eq("token_hash", createHash("sha256").update(jobToken).digest("hex"))
      .maybeSingle();
    if (error) throw error;
    if (data) await notifyComplaintResolved(data.complaint_id);
  });

/** To the resident whose payment the hostel has just checked. */
export const notifyClaimDecided = (
  claimId: string,
  kind: "payment_confirmed" | "payment_rejected",
) =>
  quietly(async () => {
    const { data, error } = await createAdminClient()
      .from("upi_claims")
      .select("hostel_id, resident_id")
      .eq("id", claimId)
      .maybeSingle();
    if (error) throw error;
    if (data) await notifyResidents(data.hostel_id, kind, data.resident_id);
  });

export const notifyMembersOfComplaint = (
  complaintId: string,
  kind: "complaint" | "complaint_reopened",
) =>
  quietly(async () => {
    const { data, error } = await createAdminClient()
      .from("complaints")
      .select("hostel_id")
      .eq("id", complaintId)
      .maybeSingle();
    if (error) throw error;
    if (data) await notifyMembers(data.hostel_id, kind);
  });

/** Rent due in three days, today, or three days ago. The daily job calls it. */
export async function sendRentReminders(): Promise<number> {
  if (!pushKeys()) return 0;
  const { data, error } = await createAdminClient().rpc("push_rent_reminders");
  if (error) throw error;
  const kinds: Record<number, ResidentNotification> = {
    3: "rent_soon",
    0: "rent_today",
    [-3]: "rent_late",
  };
  for (const [days, kind] of Object.entries(kinds)) {
    await send(
      data.filter((target) => target.due_in === Number(days)),
      toResident(kind),
    );
  }
  return data.length;
}
