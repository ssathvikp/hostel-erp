"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { actionContext } from "@/lib/actions";
import { RESIDENT_NOTICE_VERSION } from "@/lib/legal";
import { unexpectedFailure } from "@/lib/request-context";
import { formFailure, formSuccess, uuid, validateFormData, type FormState } from "@/lib/validation";

/** Staff record that a resident agreed to the privacy notice, or withdrew. */
export async function recordConsent(_previous: FormState, formData: FormData): Promise<FormState> {
  const context = await actionContext(["owner", "staff"]);
  if (!context.ok) return context.state;
  const parsed = validateFormData(
    z.object({ resident_id: uuid("Resident"), given: z.enum(["true", "false"]) }),
    formData,
  );
  if (!parsed.ok) return formFailure("That resident could not be found.");
  const { resident_id, given } = parsed.data;
  const { error } = await context.supabase.rpc("record_consent", {
    p_resident_id: resident_id,
    p_version: RESIDENT_NOTICE_VERSION,
    p_given: given === "true",
  });
  if (error) return unexpectedFailure("recordConsent", error);
  revalidatePath(`/residents/${resident_id}`);
  return formSuccess(given === "true" ? "Consent recorded." : "Withdrawal recorded.");
}
