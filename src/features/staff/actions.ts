"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { actionContext, ruleFailure } from "@/lib/actions";
import { siteUrl } from "@/lib/payments/config";
import { unexpectedFailure } from "@/lib/request-context";
import {
  email,
  formFailure,
  formSuccess,
  formValues,
  indianMobile,
  isoDate,
  optional,
  requiredText,
  rupees,
  uuid,
  validateFormData,
  type FormState,
} from "@/lib/validation";

import { STAFF_JOBS } from "./options";

const PATH = "/settings/staff";
const RULES: Record<string, string> = {
  hostel_suspended: "This hostel is not active, so nobody can be invited to it.",
  invitation_not_found: "That invitation was already used or cancelled. Refresh the page.",
};

const inviteSchema = z.object({
  full_name: requiredText("Name", 120),
  email,
  phone: optional(indianMobile),
});

/** Makes an invitation. The link is the success message: it is shown once and never stored. */
export async function inviteStaff(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["full_name", "email", "phone"]);
  const context = await actionContext(["owner"], values);
  if (!context.ok) return context.state;
  const parsed = validateFormData(inviteSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);

  const { data, error } = await context.supabase.rpc("invite_staff", {
    p_hostel_id: context.hostel.id,
    p_email: parsed.data.email,
    p_full_name: parsed.data.full_name,
    p_phone: parsed.data.phone ?? undefined,
  });
  if (error) return ruleFailure("inviteStaff", error, RULES, values);
  revalidatePath(PATH);
  return formSuccess(`${siteUrl()}/invite/${data}`);
}

export async function cancelInvitation(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await actionContext(["owner"]);
  if (!context.ok) return context.state;
  const parsed = validateFormData(z.object({ id: uuid("Invitation") }), formData);
  if (!parsed.ok) return formFailure(RULES.invitation_not_found);
  const { error } = await context.supabase.rpc("revoke_staff_invitation", { p_id: parsed.data.id });
  if (error) return ruleFailure("cancelInvitation", error, RULES);
  revalidatePath(PATH);
  return formSuccess("Invitation cancelled. Its link no longer works.");
}

/** Turns a staff sign-in off or on. Off takes effect on their next click. */
export async function setStaffAccess(_previous: FormState, formData: FormData): Promise<FormState> {
  const context = await actionContext(["owner"]);
  if (!context.ok) return context.state;
  const parsed = validateFormData(
    z.object({
      profile_id: uuid("Staff account"),
      active: z.enum(["true", "false"]),
      hostel_id: optional(uuid("Hostel")),
    }),
    formData,
  );
  if (!parsed.ok) return formFailure("That staff account could not be found.");
  const { profile_id, active, hostel_id } = parsed.data;
  const { error } = await context.supabase.rpc("set_staff_access", {
    p_profile_id: profile_id,
    p_active: active === "true",
    p_hostel_id: hostel_id ?? undefined,
  });
  if (error) return ruleFailure("setStaffAccess", error, RULES);
  revalidatePath(PATH);
  if (hostel_id) return formSuccess("Moved. They now see only the other hostel.");
  return formSuccess(active === "true" ? "Access is back on." : "Access is off.");
}

const recordSchema = z
  .object({
    record_id: optional(uuid("Record")),
    full_name: requiredText("Name", 120),
    phone: optional(indianMobile),
    job: z.enum(STAFF_JOBS, { error: "Choose a job" }),
    monthly_salary: optional(rupees("Monthly salary")),
    joined_on: isoDate("Joined"),
    left_on: optional(isoDate("Left")),
    notes: optional(requiredText("Notes", 500)),
  })
  .refine((record) => !record.left_on || record.left_on >= record.joined_on, {
    error: "The leaving date cannot be before the joining date",
    path: ["left_on"],
  });

export async function saveStaffRecord(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, Object.keys(recordSchema.shape));
  const context = await actionContext(["owner"], values);
  if (!context.ok) return context.state;
  const parsed = validateFormData(recordSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);

  const { record_id, ...record } = parsed.data;
  const table = context.supabase.from("staff_records");
  const { data, error } = record_id
    ? await table.update(record).eq("id", record_id).eq("hostel_id", context.hostel.id).select("id")
    : await table.insert({ ...record, hostel_id: context.hostel.id }).select("id");
  if (error) return unexpectedFailure("saveStaffRecord", error, values);
  if (!data.length) return formFailure("That record could not be found. Refresh the page.", values);
  revalidatePath(PATH);
  return formSuccess(`${record.full_name} saved.`);
}
