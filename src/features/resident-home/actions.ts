"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { MEALS } from "@/features/mess/options";
import { checkPhotos, savePhotos } from "@/features/resident-complaints/photos";
import { isResidentToken } from "@/features/resident-complaints/tokens";
import { AuthorizationError } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/session";
import { getHostelContext } from "@/lib/hostels/active";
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
 * What a resident does from their own page, and how staff share that page
 * and answer questions. The link is checked by the database on every call.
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
  query_question: "Write your question in a few words.",
  meal_closed: "It is too late to change this meal. Refresh the page.",
  resident_query_limit:
    "You have asked several questions today. For anything else, please ask the hostel office.",
};

const raiseSchema = z.object({
  token: z.string(),
  category_id: uuid("Category"),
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
  const lost = saved < checked.photos.length ? "&photos=lost" : "";
  redirect(`/home/${token}?view=complaints&raised=${raised.number}${lost}`);
}

const askSchema = z.object({
  token: z.string(),
  question: z
    .string({ error: "Write your question" })
    .trim()
    .min(5, { error: "Write your question in a few words" })
    .max(1000, { error: "Keep it under 1000 characters" }),
});

export async function askQuestion(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["question"]);
  const parsed = validateFormData(askSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  if (!isResidentToken(parsed.data.token)) return formFailure(LINK_DEAD, values);
  const { error } = await createAdminClient().rpc("resident_home_ask", {
    p_token: parsed.data.token,
    p_question: parsed.data.question,
  });
  if (error) {
    const message = error.hint ? RULE_MESSAGES[error.hint] : undefined;
    return message ? formFailure(message, values) : unexpectedFailure("askQuestion", error, values);
  }
  revalidatePath(`/home/${parsed.data.token}`);
  return formSuccess("Sent. The answer will appear on this page.");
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

const answerSchema = z.object({
  id: uuid("Question"),
  answer: z
    .string({ error: "Write an answer" })
    .trim()
    .min(1, { error: "Write an answer" })
    .max(2000, { error: "Keep it under 2000 characters" }),
});

export async function answerQuestion(_previous: FormState, formData: FormData): Promise<FormState> {
  const denied = await memberOnly();
  if (denied) return denied;
  const values = formValues(formData, ["answer"]);
  const parsed = validateFormData(answerSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const { active } = await getHostelContext();
  if (!active) return formFailure("Finish setting up your hostel first.", values);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("resident_queries")
    .update({ answer: parsed.data.answer })
    .eq("id", parsed.data.id)
    .eq("hostel_id", active.id)
    .select("id");
  if (error) {
    if (error.hint === "account_read_only") return formFailure(error.message, values);
    return unexpectedFailure("answerQuestion", error, values);
  }
  if (data.length === 0) {
    return formFailure("This question could not be found. Refresh the page.", values);
  }
  revalidatePath("/questions");
  return formSuccess("Answer sent.");
}
