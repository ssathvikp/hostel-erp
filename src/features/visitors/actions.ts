"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { actionContext } from "@/lib/actions";
import { unexpectedFailure } from "@/lib/request-context";
import {
  formFailure,
  formSuccess,
  formValues,
  indianMobile,
  optional,
  requiredText,
  uuid,
  validateFormData,
  type FormState,
} from "@/lib/validation";

import { VISITOR_PURPOSES } from "./options";

const visitorSchema = z.object({
  full_name: requiredText("Name", 120),
  phone: indianMobile,
  purpose: z.enum(VISITOR_PURPOSES, { error: "Choose why they came" }),
  resident_id: optional(uuid("Resident")),
  vehicle_number: optional(requiredText("Vehicle number", 20)),
  note: optional(requiredText("Note", 300)),
});

export async function signInVisitor(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, Object.keys(visitorSchema.shape));
  const context = await actionContext(["owner", "staff"], values);
  if (!context.ok) return context.state;
  const parsed = validateFormData(visitorSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const { error } = await context.supabase
    .from("visitors")
    .insert({ ...parsed.data, hostel_id: context.hostel.id });
  if (error) {
    if (error.code === "23503") {
      return formFailure(undefined, values, { resident_id: ["Choose a resident of this hostel"] });
    }
    return unexpectedFailure("signInVisitor", error, values);
  }
  revalidatePath("/visitors");
  return formSuccess(`${parsed.data.full_name} is signed in.`);
}

/** Records that a visitor left, now. A second click changes nothing. */
export async function signOutVisitor(_previous: FormState, formData: FormData): Promise<FormState> {
  const context = await actionContext(["owner", "staff"]);
  if (!context.ok) return context.state;
  const parsed = validateFormData(z.object({ id: uuid("Visitor") }), formData);
  if (!parsed.ok) return formFailure("That visitor could not be found.");
  const { data, error } = await context.supabase
    .from("visitors")
    // The database stamps its own time.
    .update({ left_at: new Date().toISOString() })
    .eq("id", parsed.data.id)
    .eq("hostel_id", context.hostel.id)
    .select("id");
  if (error) return unexpectedFailure("signOutVisitor", error);
  if (!data.length) return formFailure("That visitor could not be found.");
  revalidatePath("/visitors");
  return formSuccess("Signed out.");
}
