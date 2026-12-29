"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";

import { notifyResidents } from "@/features/push/send";
import { actionContext, ruleFailure } from "@/lib/actions";
import { logUnexpected } from "@/lib/request-context";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  formFailure,
  formSuccess,
  formValues,
  uuid,
  validateFormData,
  type FormState,
} from "@/lib/validation";

import { AUDIENCES, MESSAGE_MAX_LENGTH } from "./options";
import { checkPhoto, savePhoto } from "./photos";

/** The hostel's side of a conversation. The database decides who may read it. */

const RULES: Record<string, string> = {
  account_read_only: "This account is read-only until its subscription is paid.",
  thread_missing: "This conversation could not be found. Refresh the page.",
  message_body: "Write a message.",
  pin_unset: "They have not chosen a PIN yet, so this would not be private. Nothing was sent.",
};

const sendSchema = z.object({
  resident_id: uuid("Resident"),
  audience: z.enum(AUDIENCES),
  body: z
    .string({ error: "Write a message" })
    .trim()
    .min(1, { error: "Write a message" })
    .max(MESSAGE_MAX_LENGTH, { error: `Keep it under ${MESSAGE_MAX_LENGTH} characters` }),
});

export async function sendToResident(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["body"]);
  const context = await actionContext(["owner", "staff"], values);
  if (!context.ok) return context.state;
  const parsed = validateFormData(sendSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const checked = await checkPhoto(formData);
  if (!checked.ok) return formFailure(undefined, values, { photo: [checked.error] });
  const { data, error } = await context.supabase.rpc("message_resident", {
    p_resident_id: parsed.data.resident_id,
    p_audience: parsed.data.audience,
    p_body: parsed.data.body,
  });
  if (error) return ruleFailure("sendToResident", error, RULES, values);
  const { resident_id, audience } = parsed.data;
  const hostelId = context.hostel.id;
  const sent = data as unknown as { message_id: string; hostel_id: string };
  const saved =
    !checked.photo ||
    (await savePhoto(createAdminClient(), { ...sent, audience }, checked.photo, (path) =>
      context.supabase.rpc("message_photo", { p_message_id: sent.message_id, p_path: path }),
    ));
  after(() => notifyResidents(hostelId, "message", resident_id));
  revalidatePath("/inbox", "layout");
  revalidatePath("/dashboard");
  return formSuccess(
    saved ? "Sent. It is on their page." : "Sent, but the photo could not be saved.",
  );
}

const threadSchema = z.object({ thread_id: uuid("Conversation") });

export async function finishThread(_previous: FormState, formData: FormData): Promise<FormState> {
  const context = await actionContext(["owner", "staff"]);
  if (!context.ok) return context.state;
  const parsed = validateFormData(threadSchema, formData);
  if (!parsed.ok) return formFailure(RULES.thread_missing);
  const { error } = await context.supabase.rpc("finish_thread", {
    p_thread_id: parsed.data.thread_id,
  });
  if (error) return ruleFailure("finishThread", error, RULES);
  revalidatePath("/inbox", "layout");
  revalidatePath("/dashboard");
  return formSuccess("Marked as finished.");
}

/** Called once the conversation is on screen. A failure only leaves it unread. */
export async function markRead(threadId: string): Promise<void> {
  if (!threadSchema.safeParse({ thread_id: threadId }).success) return;
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_thread_read", { p_thread_id: threadId });
  if (error && !(error.hint && error.hint in RULES)) await logUnexpected("markRead", error);
}

const residentSchema = z.object({ resident_id: uuid("Resident") });

/** For a resident who forgot the PIN of their private messages. Owners only. */
export async function resetPin(_previous: FormState, formData: FormData): Promise<FormState> {
  const context = await actionContext(["owner"]);
  if (!context.ok) return context.state;
  const parsed = validateFormData(residentSchema, formData);
  if (!parsed.ok) return formFailure("That resident could not be found.");
  const { error } = await context.supabase.rpc("reset_resident_pin", {
    p_resident_id: parsed.data.resident_id,
  });
  if (error) return ruleFailure("resetPin", error, RULES);
  return formSuccess("PIN removed. They choose a new one the next time they open the page.");
}
