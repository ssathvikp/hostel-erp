"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";

import { notifyMassMessage } from "@/features/push/send";
import { actionContext, ruleFailure } from "@/lib/actions";
import { deliverOutbox } from "@/lib/outbox/deliver";
import { logUnexpected } from "@/lib/request-context";
import { formFailure, validateFormData, type FormState } from "@/lib/validation";

import { markSchema, messageSchema, type MarkState } from "./schemas";

const RULES: Record<string, string> = {
  account_read_only: "This account is read-only until its subscription is paid.",
  message_nobody:
    "Nobody is left to send this to. They have paid, left, or were already reminded today. Refresh the page to see who is still to be told.",
};

/** SMS goes out 50 at a time; a failure is left for the next run. */
const SMS_ROUNDS = 10;

async function deliverSms() {
  for (let round = 0; round < SMS_ROUNDS; round += 1) {
    const { sms } = await deliverOutbox();
    if (sms.sent === 0 || sms.failed > 0) return;
  }
}

/**
 * Sends a message to the people the sender agreed to, then opens its report.
 * The database reads every amount again and passes over whoever has paid.
 */
export async function sendMassMessage(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await actionContext(["owner", "staff"]);
  if (!context.ok) return context.state;
  const parsed = validateFormData(messageSchema, formData);
  if (!parsed.ok) return formFailure(undefined, undefined, parsed.fieldErrors);
  const message = parsed.data;
  const { data: id, error } = await context.supabase.rpc("send_mass_message", {
    p_hostel_id: context.hostel.id,
    p_request_id: message.request_id,
    p_title: message.title,
    p_body: message.body,
    p_kind: message.kind,
    p_audience: message.audience,
    p_value: message.value ?? undefined,
    p_resident_ids: message.residents,
    p_again: message.again,
    p_sms: message.sms,
    p_repeat: message.repeat,
  });
  if (error?.hint === "message_repeat") {
    return formFailure(undefined, undefined, {
      repeat: ["You sent this same message a few minutes ago. Do you want to send it again?"],
    });
  }
  if (error) return ruleFailure("sendMassMessage", error, RULES);
  after(() => notifyMassMessage(id));
  if (message.sms) {
    after(() => deliverSms().catch((failed) => logUnexpected("sendMassMessage sms", failed)));
  }
  redirect(`/messages/${id}`);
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
