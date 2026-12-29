"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";

import { notifyResidents } from "@/features/push/send";
import { actionContext, ruleFailure } from "@/lib/actions";
import {
  formFailure,
  formSuccess,
  formValues,
  isoDate,
  uuid,
  validateFormData,
  type FormState,
} from "@/lib/validation";

/** The office's side of a leaving notice. */

const RULES: Record<string, string> = {
  account_read_only: "This account is read-only until its subscription is paid.",
  resident_not_found: "That resident could not be found.",
  leave_no_bed: "Only a resident with a bed can give notice.",
  leave_day: "Choose a day from today, within a year.",
  leave_changed: "They have changed this since you opened the page. Refresh it to see the new day.",
};

const setSchema = z.object({ resident_id: uuid("Resident"), leave_on: isoDate("Leaving day") });

function refresh(residentId: string) {
  revalidatePath(`/residents/${residentId}`);
  revalidatePath("/residents");
  revalidatePath("/occupancy");
  revalidatePath("/dashboard");
}

/** Agrees to the day a resident gave: that notice, not whatever is there now. */
export async function confirmLeaving(_previous: FormState, formData: FormData): Promise<FormState> {
  const context = await actionContext(["owner", "staff"]);
  if (!context.ok) return context.state;
  const parsed = validateFormData(z.object({ notice_id: uuid("Notice") }), formData);
  if (!parsed.ok) return formFailure(RULES.resident_not_found);
  const { data, error } = await context.supabase.rpc("confirm_leaving", {
    p_notice_id: parsed.data.notice_id,
  });
  if (error) return ruleFailure("confirmLeaving", error, RULES);
  after(() => notifyResidents(context.hostel.id, "leaving_confirmed", data));
  refresh(data);
  return formSuccess("Leaving day confirmed. It shows on their page.");
}

/** Records or changes a day the resident told staff. */
export async function setLeaving(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["leave_on"]);
  const context = await actionContext(["owner", "staff"], values);
  if (!context.ok) return context.state;
  const parsed = validateFormData(setSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const { resident_id, leave_on } = parsed.data;
  const { error } = await context.supabase.rpc("set_leaving", {
    p_resident_id: resident_id,
    p_leave_on: leave_on,
  });
  if (error) return ruleFailure("setLeaving", error, RULES, values);
  after(() => notifyResidents(context.hostel.id, "leaving_confirmed", resident_id));
  refresh(resident_id);
  return formSuccess("Leaving day confirmed. It shows on their page.");
}

export async function cancelLeaving(_previous: FormState, formData: FormData): Promise<FormState> {
  const context = await actionContext(["owner", "staff"]);
  if (!context.ok) return context.state;
  const parsed = validateFormData(z.object({ resident_id: uuid("Resident") }), formData);
  if (!parsed.ok) return formFailure(RULES.resident_not_found);
  const { error } = await context.supabase.rpc("cancel_leaving", {
    p_resident_id: parsed.data.resident_id,
  });
  if (error) return ruleFailure("cancelLeaving", error, RULES);
  refresh(parsed.data.resident_id);
  return formSuccess("They are staying.");
}
