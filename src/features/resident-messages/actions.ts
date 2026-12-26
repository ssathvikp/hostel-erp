"use server";

import { redirect } from "next/navigation";

import { actionContext, ruleFailure } from "@/lib/actions";
import { logUnexpected } from "@/lib/request-context";
import { formFailure, formValues, validateFormData, type FormState } from "@/lib/validation";

import { markSchema, messageSchema, type MarkState } from "./schemas";

const RULES: Record<string, string> = {
  account_read_only: "This account is read-only until its subscription is paid.",
  message_nobody: "Nobody fits that choice right now. Choose someone else.",
};

/** Saves the message and its people, then opens the page to send it from. */
export async function createMessage(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["title", "body", "audience", "floor", "room"]);
  const context = await actionContext(["owner", "staff"], values);
  if (!context.ok) return context.state;
  const parsed = validateFormData(messageSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const { title, body, audience, value } = parsed.data;
  const { data, error } = await context.supabase.rpc("create_resident_message", {
    p_hostel_id: context.hostel.id,
    p_title: title,
    p_body: body,
    p_audience: audience,
    p_value: value ?? undefined,
  });
  if (error) return ruleFailure("createMessage", error, RULES, values);
  redirect(`/messages/${data}`);
}

/** Notes that a chat was opened or skipped. Returns whether it was saved. */
export async function markRecipient(
  messageId: string,
  residentId: string,
  state: MarkState,
): Promise<boolean> {
  const context = await actionContext(["owner", "staff"]);
  if (!context.ok) return false;
  const parsed = markSchema.safeParse({ messageId, residentId, state });
  if (!parsed.success) return false;
  const { error } = await context.supabase.rpc("mark_message_recipient", {
    p_message_id: parsed.data.messageId,
    p_resident_id: parsed.data.residentId,
    p_state: parsed.data.state,
  });
  if (error) await logUnexpected("markRecipient", error);
  return !error;
}
