"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { actionContext } from "@/lib/actions";
import { addDays } from "@/lib/days";
import { unexpectedFailure } from "@/lib/request-context";
import {
  formFailure,
  formSuccess,
  formValues,
  indianMobile,
  isoDate,
  optional,
  requiredText,
  todayIst,
  uuid,
  validateFormData,
  type FormState,
} from "@/lib/validation";
import { SHARING_TYPES } from "@/types";

const DUPLICATE = "Someone with this number is already on the list.";
const NOT_FOUND = "That enquiry could not be found.";

/** A day from today to a year ahead. */
const comingDay = (label: string) =>
  isoDate(label).refine((day) => day >= todayIst() && day <= addDays(todayIst(), 365), {
    error: "Choose a day from today to a year ahead",
  });

const enquirySchema = z.object({
  full_name: requiredText("Name", 120),
  phone: indianMobile,
  sharing_type: optional(z.enum(SHARING_TYPES, { error: "Choose a sharing type" })),
  move_in_on: optional(comingDay("Move-in day")),
  follow_up_on: comingDay("Day to call"),
  note: optional(requiredText("Note", 500)),
});

function refresh() {
  revalidatePath("/enquiries");
  revalidatePath("/dashboard");
}

export async function addEnquiry(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, Object.keys(enquirySchema.shape));
  const context = await actionContext(["owner", "staff"], values);
  if (!context.ok) return context.state;
  const parsed = validateFormData(enquirySchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const { error } = await context.supabase
    .from("enquiries")
    .insert({ ...parsed.data, hostel_id: context.hostel.id });
  if (error) {
    if (error.code === "23505") return formFailure(undefined, values, { phone: [DUPLICATE] });
    return unexpectedFailure("addEnquiry", error, values);
  }
  refresh();
  return formSuccess(`${parsed.data.full_name} is on the list.`);
}

/** Moves the day to call someone. */
export async function setFollowUp(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["follow_up_on"]);
  const context = await actionContext(["owner", "staff"], values);
  if (!context.ok) return context.state;
  const parsed = validateFormData(
    z.object({ id: uuid("Enquiry"), follow_up_on: comingDay("Day to call") }),
    formData,
  );
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const { data, error } = await context.supabase
    .from("enquiries")
    .update({ follow_up_on: parsed.data.follow_up_on })
    .eq("id", parsed.data.id)
    .eq("hostel_id", context.hostel.id)
    .is("outcome", null)
    .select("id");
  if (error) return unexpectedFailure("setFollowUp", error, values);
  if (!data.length) return formFailure(NOT_FOUND, values);
  refresh();
  return formSuccess("Saved.");
}

/** Takes an enquiry off the list, or puts it back. */
export async function closeEnquiry(_previous: FormState, formData: FormData): Promise<FormState> {
  const context = await actionContext(["owner", "staff"]);
  if (!context.ok) return context.state;
  const parsed = validateFormData(
    z.object({ id: uuid("Enquiry"), outcome: z.enum(["joined", "lost", "open"]) }),
    formData,
  );
  if (!parsed.ok) return formFailure(NOT_FOUND);
  const { id, outcome } = parsed.data;
  const { data, error } = await context.supabase
    .from("enquiries")
    .update(
      // Someone put back would otherwise wait for a call on a day long past.
      outcome === "open" ? { outcome: null, follow_up_on: todayIst() } : { outcome },
    )
    .eq("id", id)
    .eq("hostel_id", context.hostel.id)
    .select("id");
  if (error) {
    if (error.code === "23505") return formFailure(DUPLICATE);
    return unexpectedFailure("closeEnquiry", error);
  }
  if (!data.length) return formFailure(NOT_FOUND);
  refresh();
  return formSuccess("Saved.");
}
