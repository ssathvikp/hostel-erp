"use server";

import { z } from "zod";

import { requireOwnPhone } from "@/features/resident-accounts/session";
import { isResidentToken } from "@/features/resident-complaints/tokens";
import { getLanguage } from "@/features/resident-home/i18n/server";
import { logUnexpected } from "@/lib/request-context";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

import { isPushEndpoint } from "./hosts";

/**
 * Turns notifications on and off for one browser. `token` is the resident's
 * page; without it, the person is whoever is signed in. The database checks
 * both, and every answer is a plain yes or no.
 */
const endpoint = z.string().max(1000).refine(isPushEndpoint);
const base64url = z.string().regex(/^[A-Za-z0-9_-]{16,100}$/);
const subscription = z.object({
  endpoint,
  keys: z.object({ p256dh: base64url, auth: base64url }),
});
const owner = z.string().refine(isResidentToken).nullable();

type Outcome = { error: { hint?: string | null; code?: string } | null };

async function done(where: string, { error }: Outcome): Promise<boolean> {
  // A link that was replaced, or a sign-in that ended, is not a fault.
  if (error && error.hint !== "resident_link" && error.code !== "42501") {
    await logUnexpected(where, error);
  }
  return !error;
}

export async function turnOnNotifications(token: string | null, value: unknown): Promise<boolean> {
  const parsed = subscription.safeParse(value);
  if (!parsed.success || !owner.safeParse(token).success) return false;
  if (token) await requireOwnPhone(token);
  const phone = {
    p_endpoint: parsed.data.endpoint,
    p_p256dh: parsed.data.keys.p256dh,
    p_auth: parsed.data.keys.auth,
  };
  return done(
    "turnOnNotifications",
    token
      ? await createAdminClient().rpc("resident_home_push_on", {
          p_token: token,
          ...phone,
          p_language: (await getLanguage()).language,
        })
      : await (await createClient()).rpc("push_on", phone),
  );
}

export async function turnOffNotifications(token: string | null, value: unknown): Promise<boolean> {
  const parsed = endpoint.safeParse(value);
  if (!parsed.success || !owner.safeParse(token).success) return false;
  if (token) await requireOwnPhone(token);
  const phone = { p_endpoint: parsed.data };
  return done(
    "turnOffNotifications",
    token
      ? await createAdminClient().rpc("resident_home_push_off", { p_token: token, ...phone })
      : await (await createClient()).rpc("push_off", phone),
  );
}

export async function notificationsAreOn(token: string | null, value: unknown): Promise<boolean> {
  const parsed = endpoint.safeParse(value);
  if (!parsed.success || !owner.safeParse(token).success) return false;
  if (token) await requireOwnPhone(token);
  const phone = { p_endpoint: parsed.data };
  const result = token
    ? await createAdminClient().rpc("resident_home_push_is_on", { p_token: token, ...phone })
    : await (await createClient()).rpc("push_is_on", phone);
  return (await done("notificationsAreOn", result)) && result.data === true;
}
