"use server";

import { revalidatePath } from "next/cache";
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

/** The resident's side, from their own page. The database checks the link. */

const LINK_DEAD = "This link no longer works. Ask the hostel office for a new one.";
const CHOOSE_DAY = "Choose a day from today, within a year.";

const RULES: Record<string, string> = {
  resident_link: LINK_DEAD,
  leave_day: CHOOSE_DAY,
  leave_confirmed: "The hostel has already confirmed your day. Write to the office to change it.",
  leave_limit: "You have changed this many times today. Please tell the hostel office.",
};

const leaveSchema = z.object({
  token: z.string(),
  leave_on: z.iso.date({ error: CHOOSE_DAY }),
  note: z.string().trim().max(500, { error: "Keep it under 500 characters" }).default(""),
});

export async function tellLeaving(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["leave_on", "note"]);
  const parsed = validateFormData(leaveSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const { token, leave_on, note } = parsed.data;
  if (!isResidentToken(token)) return formFailure(LINK_DEAD, values);
  await requireOwnPhone(token);
  const { data, error } = await createAdminClient().rpc("resident_home_leave", {
    p_token: token,
    p_leave_on: leave_on,
    p_note: note,
  });
  if (error) {
    const message = error.hint ? RULES[error.hint] : undefined;
    return message ? formFailure(message, values) : unexpectedFailure("tellLeaving", error, values);
  }
  after(() => notifyMembers(data, "leaving"));
  revalidatePath(`/home/${token}`);
  return formSuccess();
}

/** Staying after all, while the hostel has not confirmed. */
export async function tellStaying(_previous: FormState, formData: FormData): Promise<FormState> {
  const token = formData.get("token");
  if (!isResidentToken(token)) return formFailure(LINK_DEAD);
  await requireOwnPhone(token);
  const { error } = await createAdminClient().rpc("resident_home_stay", { p_token: token });
  if (error) {
    const message = error.hint ? RULES[error.hint] : undefined;
    return message ? formFailure(message) : unexpectedFailure("tellStaying", error);
  }
  revalidatePath(`/home/${token}`);
  return formSuccess();
}
