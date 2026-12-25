"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";

import { actionContext, ruleFailure } from "@/lib/actions";
import { deliverOutboxQuietly } from "@/lib/outbox/deliver";
import { unexpectedFailure } from "@/lib/request-context";
import {
  formFailure,
  formSuccess,
  formValues,
  integer,
  uuid,
  validateFormData,
  type FormState,
} from "@/lib/validation";

const tick = z
  .literal("on")
  .optional()
  .transform((value) => value === "on");

const settingsSchema = z.object({
  fee_reminders: tick,
  remind_days_before: integer("Days before", 0, 10),
  overdue_every_days: integer("Days between reminders", 1, 30),
  overdue_max: integer("Reminders", 1, 10),
  receipts: tick,
  stay_messages: tick,
  owner_stay_emails: tick,
  escalation_alerts: tick,
});

/** Chooses which messages the hostel sends (EP-11). */
export async function saveMessageSettings(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, Object.keys(settingsSchema.shape));
  const context = await actionContext(["owner"], values);
  if (!context.ok) return context.state;
  const parsed = validateFormData(settingsSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);

  const { error } = await context.supabase
    .from("message_settings")
    .upsert({ hostel_id: context.hostel.id, ...parsed.data });
  if (error) return unexpectedFailure("saveMessageSettings", error, values);
  revalidatePath("/settings/messages");
  return formSuccess("Message settings saved.");
}

/** Queues a message that failed, or was not sent in time, once more. */
export async function retryMessage(_previous: FormState, formData: FormData): Promise<FormState> {
  const context = await actionContext(["owner"]);
  if (!context.ok) return context.state;
  const parsed = validateFormData(z.object({ id: uuid("Message") }), formData);
  if (!parsed.ok) return formFailure("That message could not be found.");
  const { error } = await context.supabase.rpc("retry_message", { p_id: parsed.data.id });
  if (error) {
    return ruleFailure("retryMessage", error, {
      message_not_retryable: "This message was already sent or is no longer needed.",
    });
  }
  after(deliverOutboxQuietly);
  revalidatePath("/settings/messages");
  return formSuccess("Trying again now.");
}
