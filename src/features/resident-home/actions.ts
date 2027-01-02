"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import { MEALS } from "@/features/mess/options";
import { notifyMembers } from "@/features/push/send";
import { checkPhotos, savePhotos } from "@/features/resident-complaints/photos";
import { requireOwnPhone } from "@/features/resident-accounts/session";
import { isResidentToken } from "@/features/resident-complaints/tokens";
import { AuthorizationError } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/session";
import { RESIDENT_NOTICE_VERSION } from "@/lib/legal";
import { unexpectedFailure } from "@/lib/request-context";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  formFailure,
  formSuccess,
  formValues,
  isoDate,
  uuid,
  validateFormData,
  type FormState,
} from "@/lib/validation";

/**
 * What a resident does from their own page, and how staff share that page. The link is checked by the database on every call.
 */

const LINK_DEAD = "This link no longer works. Ask the hostel office for a new one.";

const RULE_MESSAGES: Record<string, string> = {
  resident_link: LINK_DEAD,
  resident_reporting_off:
    "Reporting is turned off right now. Please tell the warden or the hostel office.",
  complaint_description: "Describe the problem in a few words.",
  complaint_category: "Choose what the problem is about.",
  resident_complaint_limit:
    "You have reported several problems today. For anything else, please tell the hostel office.",
  meal_closed: "It is too late to change this meal. Refresh the page.",
};

const raiseSchema = z.object({
  token: z.string(),
  category_id: z.uuid({ error: "Choose what the problem is about." }),
  description: z
    .string({ error: "Describe the problem" })
    .trim()
    .min(5, { error: "Describe the problem in a few words" })
    .max(1000, { error: "Keep it under 1000 characters" }),
});

export async function raiseFromHome(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["category_id", "description"]);
  const parsed = validateFormData(raiseSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const { token, category_id, description } = parsed.data;
  if (!isResidentToken(token)) return formFailure(LINK_DEAD, values);
  await requireOwnPhone(token);
  const checked = await checkPhotos(formData);
  if (!checked.ok) return formFailure(undefined, values, { photos: [checked.error] });

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("resident_home_complain", {
    p_token: token,
    p_category_id: category_id,
    p_description: description,
  });
  if (error) {
    const message = error.hint ? RULE_MESSAGES[error.hint] : undefined;
    return message
      ? formFailure(message, values)
      : unexpectedFailure("raiseFromHome", error, values);
  }
  const raised = data as unknown as { id: string; number: number; hostel_id: string };
  const saved = await savePhotos(
    admin,
    { id: raised.id, hostelId: raised.hostel_id },
    checked.photos,
    (path) =>
      admin.rpc("resident_home_attach", {
        p_token: token,
        p_complaint_id: raised.id,
        p_path: path,
      }),
  );
  after(() => notifyMembers(raised.hostel_id, "complaint"));
  const lost = saved < checked.photos.length ? "&photos=lost" : "";
  redirect(`/home/${token}?view=complaints&raised=${raised.number}${lost}`);
}

const mealSchema = z.object({
  token: z.string(),
  day: isoDate("Day"),
  meal: z.enum(MEALS),
  skip: z.enum(["true", "false"]),
});

/** Tells the kitchen the resident will not eat a coming meal, or will after all. */
export async function skipMeal(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = validateFormData(mealSchema, formData);
  if (!parsed.ok || !isResidentToken(parsed.data.token)) return formFailure(LINK_DEAD);
  const { token, day, meal, skip } = parsed.data;
  await requireOwnPhone(token);
  const { error } = await createAdminClient().rpc("resident_home_meal", {
    p_token: token,
    p_day: day,
    p_meal: meal,
    p_skip: skip === "true",
  });
  if (error) {
    const message = error.hint ? RULE_MESSAGES[error.hint] : undefined;
    return message ? formFailure(message) : unexpectedFailure("skipMeal", error);
  }
  revalidatePath(`/home/${token}`);
  return formSuccess("Saved.");
}

/** The resident agrees to the privacy notice, on their own page. */
export async function giveConsent(_previous: FormState, formData: FormData): Promise<FormState> {
  const token = formData.get("token");
  if (!isResidentToken(token)) return formFailure(LINK_DEAD);
  await requireOwnPhone(token);
  const { error } = await createAdminClient().rpc("resident_home_consent", {
    p_token: token,
    p_version: RESIDENT_NOTICE_VERSION,
  });
  if (error) {
    const message = error.hint ? RULE_MESSAGES[error.hint] : undefined;
    return message ? formFailure(message) : unexpectedFailure("giveConsent", error);
  }
  revalidatePath(`/home/${token}`);
  return formSuccess("Thank you.");
}

/** The resident withdraws that consent. What was recorded before stays. */
export async function withdrawConsent(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const token = formData.get("token");
  if (!isResidentToken(token)) return formFailure(LINK_DEAD);
  await requireOwnPhone(token);
  const { error } = await createAdminClient().rpc("resident_home_withdraw_consent", {
    p_token: token,
  });
  if (error) {
    const message = error.hint ? RULE_MESSAGES[error.hint] : undefined;
    return message ? formFailure(message) : unexpectedFailure("withdrawConsent", error);
  }
  revalidatePath(`/home/${token}`);
  return formSuccess();
}

// ---------------------------------------------------------------------------
// Staff side
// ---------------------------------------------------------------------------

async function memberOnly(): Promise<FormState | null> {
  try {
    await requireRole(["owner", "staff"]);
    return null;
  } catch (error) {
    if (error instanceof AuthorizationError) return formFailure(error.message);
    throw error;
  }
}

const linkSchema = z.object({
  resident_id: uuid("Resident"),
  regenerate: z.enum(["true", "false"]).default("false"),
});

/** Makes the resident's personal link, or a new one that stops the old. */
export async function makeResidentLink(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const denied = await memberOnly();
  if (denied) return denied;
  const parsed = validateFormData(linkSchema, formData);
  if (!parsed.ok) return formFailure("That resident could not be found.");
  const { resident_id, regenerate } = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("resident_link", {
    p_resident_id: resident_id,
    p_regenerate: regenerate === "true",
  });
  if (error) {
    if (error.hint === "account_read_only") return formFailure(error.message);
    return unexpectedFailure("makeResidentLink", error);
  }
  revalidatePath(`/residents/${resident_id}`);
  return formSuccess(
    regenerate === "true" ? "New link made. The old one no longer works." : "Link ready to share.",
  );
}
