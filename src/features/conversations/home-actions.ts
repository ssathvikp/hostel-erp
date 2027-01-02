"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { after } from "next/server";
import { z } from "zod";

import { notifyMembers } from "@/features/push/send";
import { requireOwnPhone } from "@/features/resident-accounts/session";
import { isResidentToken } from "@/features/resident-complaints/tokens";
import { unexpectedFailure } from "@/lib/request-context";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  formFailure,
  formSuccess,
  formValues,
  validateFormData,
  type FormState,
} from "@/lib/validation";

import { AUDIENCES, MESSAGE_MAX_LENGTH } from "./options";
import { checkPhoto, savePhoto } from "./photos";
import { PIN_COOKIE } from "./queries";

/**
 * The resident's side, from their own page. The database checks the link on
 * every call, and the PIN session for messages to the owner.
 */

const LINK_DEAD = "This link no longer works. Ask the hostel office for a new one.";

const RULES: Record<string, string> = {
  resident_link: LINK_DEAD,
  resident_reporting_off:
    "Messages to the office are turned off right now. Please tell the warden or the hostel office.",
  message_body: "Write a message.",
  message_limit: "You have sent many messages today. Please call or visit the hostel office.",
  pin_needed: "Your PIN has timed out. Refresh the page and enter it again.",
  pin_digits: "Choose 4 digits.",
  pin_easy: "That is too easy to guess. Choose another.",
  pin_exists: "A PIN is already set. Refresh the page and enter it.",
};

const sendSchema = z.object({
  token: z.string(),
  audience: z.enum(AUDIENCES),
  body: z
    .string({ error: "Write a message" })
    .trim()
    .min(1, { error: "Write a message" })
    .max(MESSAGE_MAX_LENGTH, { error: `Keep it under ${MESSAGE_MAX_LENGTH} characters` }),
});

export async function sendFromHome(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["body"]);
  const parsed = validateFormData(sendSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const { token, audience, body } = parsed.data;
  if (!isResidentToken(token)) return formFailure(LINK_DEAD, values);
  await requireOwnPhone(token);
  const checked = await checkPhoto(formData);
  if (!checked.ok) return formFailure(undefined, values, { photo: [checked.error] });

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("resident_home_send", {
    p_token: token,
    p_audience: audience,
    p_session: (await cookies()).get(PIN_COOKIE)?.value ?? "",
    p_body: body,
  });
  if (error) {
    const message = error.hint ? RULES[error.hint] : undefined;
    return message
      ? formFailure(message, values)
      : unexpectedFailure("sendFromHome", error, values);
  }
  const sent = data as unknown as { message_id: string; hostel_id: string };
  const saved =
    !checked.photo ||
    (await savePhoto(admin, { ...sent, audience }, checked.photo, (path) =>
      admin.rpc("resident_home_message_photo", {
        p_token: token,
        p_message_id: sent.message_id,
        p_path: path,
      }),
    ));
  after(() => notifyMembers(sent.hostel_id, audience === "owner" ? "private_message" : "message"));
  revalidatePath(`/home/${token}`);
  return formSuccess(
    saved ? "Sent. The reply will appear here." : "Sent, but the photo could not be saved.",
  );
}

const PIN_MESSAGES: Record<string, string> = {
  wrong: "That PIN is not right.",
  locked: "Too many wrong tries. Try again in an hour.",
  blocked: "Too many wrong tries. Ask the owner to remove the PIN, then choose a new one.",
  unset: "No PIN is set yet. Refresh the page to choose one.",
};

async function openSession(token: string, session: string): Promise<FormState> {
  (await cookies()).set(PIN_COOKIE, session, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    // Sent only with this resident's own page.
    path: `/home/${token}`,
    maxAge: 30 * 60,
  });
  revalidatePath(`/home/${token}`);
  return formSuccess();
}

const pinSchema = z.object({
  token: z.string(),
  pin: z.string({ error: "Enter 4 digits" }).regex(/^\d{4}$/, { error: "Enter 4 digits" }),
});

export async function choosePin(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = validateFormData(pinSchema, formData);
  if (!parsed.ok) return formFailure(undefined, undefined, parsed.fieldErrors);
  const { token, pin } = parsed.data;
  if (!isResidentToken(token)) return formFailure(LINK_DEAD);
  await requireOwnPhone(token);
  const { data, error } = await createAdminClient().rpc("resident_home_set_pin", {
    p_token: token,
    p_pin: pin,
  });
  if (error) {
    const message = error.hint ? RULES[error.hint] : undefined;
    return message ? formFailure(message) : unexpectedFailure("choosePin", error);
  }
  return openSession(token, data);
}

export async function enterPin(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = validateFormData(pinSchema, formData);
  if (!parsed.ok) return formFailure(undefined, undefined, parsed.fieldErrors);
  const { token, pin } = parsed.data;
  if (!isResidentToken(token)) return formFailure(LINK_DEAD);
  await requireOwnPhone(token);
  const { data, error } = await createAdminClient().rpc("resident_home_enter_pin", {
    p_token: token,
    p_pin: pin,
  });
  if (error) {
    const message = error.hint ? RULES[error.hint] : undefined;
    return message ? formFailure(message) : unexpectedFailure("enterPin", error);
  }
  const result = data as { status: string; session?: string };
  return result.status === "ok" && result.session
    ? openSession(token, result.session)
    : formFailure(PIN_MESSAGES[result.status] ?? PIN_MESSAGES.wrong);
}
