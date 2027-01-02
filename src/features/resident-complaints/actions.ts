"use server";

import type { PostgrestError } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import { notifyMembersOfComplaint } from "@/features/push/send";
import { requireOwnPhone } from "@/features/resident-accounts/session";
import { deliverOutboxQuietly } from "@/lib/outbox/deliver";
import { logUnexpected, unexpectedFailure } from "@/lib/request-context";
import { smsProvider } from "@/lib/sms/provider";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  formFailure,
  formSuccess,
  formValues,
  indianMobile,
  uuid,
  validateFormData,
  type FormState,
} from "@/lib/validation";

import { checkPhotos, savePhotos } from "./photos";
import { RESIDENT_COOKIE, isResidentToken, isRoomToken, isStatusToken } from "./tokens";

/**
 * What a resident does from their room's QR code (E15-T3) and status link
 * (E15-T4). There is no account: the room token says where, the one-time
 * code proves who, and the database checks both again on every call. Every
 * refusal that could reveal whether a number lives in a room reads exactly
 * like success.
 */

const NOT_AVAILABLE =
  "Reporting from your room is not available right now. Please tell the warden or the hostel office.";
const CODE_SENT =
  "If this number belongs to a resident of this room, we have sent a code to it by SMS. It expires in 10 minutes.";
const CODE_WRONG = "That code is not right or has expired. Check it, or ask for a new one.";

const RULE_MESSAGES: Record<string, string> = {
  resident_session: "Your session has ended. Scan the code in your room again.",
  complaint_description: "Describe the problem in a few words.",
  complaint_category: "Choose what the problem is about.",
  resident_complaint_limit:
    "You have reported several problems today. For anything else, please tell the hostel office.",
  resident_status: "This link no longer works.",
  resident_link: "This link no longer works. Ask the hostel office for a new one.",
  complaint_not_resolved: "This complaint is not waiting for your answer.",
  reason_required: "Tell us what is still wrong.",
  rating_range: "Rate from 1 to 5.",
};

async function failure(action: string, error: PostgrestError, values?: Record<string, string>) {
  const message = error.code === "P0001" && error.hint ? RULE_MESSAGES[error.hint] : undefined;
  return message ? formFailure(message, values) : unexpectedFailure(action, error, values);
}

// ---------------------------------------------------------------------------
// Proving who you are
// ---------------------------------------------------------------------------

const phoneSchema = z.object({ token: z.string(), phone: indianMobile });

export type CodeState = FormState & { phone?: string };

export async function requestResidentCode(
  _previous: CodeState,
  formData: FormData,
): Promise<CodeState> {
  const values = formValues(formData, ["phone"]);
  const parsed = validateFormData(phoneSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  if (!isRoomToken(parsed.data.token)) return formFailure(NOT_AVAILABLE, values);
  const sms = smsProvider();
  if (!sms) return formFailure(NOT_AVAILABLE, values);

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("resident_request_code", {
    p_token: parsed.data.token,
    p_phone: parsed.data.phone,
  });
  if (error) return unexpectedFailure("requestResidentCode", error, values);

  const issued = data as {
    code: string;
    phone: string;
    hostel_id: string;
    hostel_name: string;
  } | null;
  if (issued) {
    try {
      const { id } = await sms.send({
        to: issued.phone,
        kind: "resident_code",
        variables: [issued.code, issued.hostel_name.slice(0, 30)],
      });
      // Kept for the record without the code itself.
      await admin.from("sms_outbox").insert({
        hostel_id: issued.hostel_id,
        to_phone: issued.phone,
        kind: "resident_code",
        variables: ["******", issued.hostel_name.slice(0, 30)],
        preview: "One-time code",
        sent_at: new Date().toISOString(),
        attempts: 1,
        provider_id: id,
      });
    } catch (sendError) {
      await logUnexpected("requestResidentCode:send", sendError);
      return formFailure("The code could not be sent just now. Try again in a minute.", values);
    }
  }
  return { ...formSuccess(CODE_SENT), phone: parsed.data.phone };
}

const verifySchema = z.object({
  token: z.string(),
  phone: indianMobile,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, { error: "Enter the 6-digit code" }),
});

export async function verifyResidentCode(
  _previous: CodeState,
  formData: FormData,
): Promise<CodeState> {
  const values = formValues(formData, ["phone"]);
  const parsed = validateFormData(verifySchema, formData);
  if (!parsed.ok)
    return { ...formFailure(undefined, values, parsed.fieldErrors), phone: values.phone };
  if (!isRoomToken(parsed.data.token)) return formFailure(NOT_AVAILABLE, values);

  const { data: session, error } = await createAdminClient().rpc("resident_verify_code", {
    p_token: parsed.data.token,
    p_phone: parsed.data.phone,
    p_code: parsed.data.code,
  });
  if (error) return unexpectedFailure("verifyResidentCode", error, values);
  if (!session) return { ...formFailure(CODE_WRONG, values), phone: parsed.data.phone };

  (await cookies()).set(RESIDENT_COOKIE, session, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/r",
    maxAge: 2 * 60 * 60,
  });
  redirect(`/r/${parsed.data.token}`);
}

// ---------------------------------------------------------------------------
// Raising a complaint
// ---------------------------------------------------------------------------

const raiseSchema = z.object({
  token: z.string(),
  category_id: uuid("Category"),
  description: z
    .string({ error: "Describe the problem" })
    .trim()
    .min(5, { error: "Describe the problem in a few words" })
    .max(1000, { error: "Keep it under 1000 characters" }),
});

export async function raiseResidentComplaint(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = formValues(formData, ["category_id", "description"]);
  const parsed = validateFormData(raiseSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const session = (await cookies()).get(RESIDENT_COOKIE)?.value;
  if (!session || !isResidentToken(session) || !isRoomToken(parsed.data.token)) {
    return formFailure(RULE_MESSAGES.resident_session, values);
  }

  // Check the photos before anything is saved.
  const checked = await checkPhotos(formData);
  if (!checked.ok) return formFailure(undefined, values, { photos: [checked.error] });

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("resident_raise_complaint", {
    p_session: session,
    p_category_id: parsed.data.category_id,
    p_description: parsed.data.description,
  });
  if (error) return failure("raiseResidentComplaint", error, values);
  const raised = data as { id: string; number: number; status_token: string };

  // The complaint is already saved, so a problem with its photos is told, not
  // thrown: an error page here would make the resident report it twice.
  let saved = 0;
  if (checked.photos.length > 0) {
    const { data: complaint, error: readError } = await admin
      .from("complaints")
      .select("hostel_id")
      .eq("id", raised.id)
      .single();
    if (readError) await logUnexpected("raiseResidentComplaint:photos", readError);
    else
      saved = await savePhotos(
        admin,
        { id: raised.id, hostelId: complaint.hostel_id },
        checked.photos,
        (path) =>
          admin.rpc("resident_add_attachment", {
            p_session: session,
            p_complaint_id: raised.id,
            p_path: path,
          }),
      );
  }

  after(deliverOutboxQuietly);
  after(() => notifyMembersOfComplaint(raised.id, "complaint"));
  const lost = saved < checked.photos.length ? "&photos=lost" : "";
  redirect(`/c/${raised.status_token}?raised=${raised.number}${lost}`);
}

export async function endResidentSession(): Promise<void> {
  (await cookies()).delete({ name: RESIDENT_COOKIE, path: "/r" });
}

// ---------------------------------------------------------------------------
// Confirming a fix (E15-T4)
// ---------------------------------------------------------------------------

const respondSchema = z.object({
  token: z.string(),
  // The SMS status link, or the resident's own page.
  via: z.enum(["status", "home"]).default("status"),
  complaint_id: uuid("Complaint"),
  fixed: z.enum(["yes", "no"]),
  rating: z
    .string()
    .optional()
    .transform((value) => (value ? Number(value) : null))
    .refine((value) => value === null || (Number.isInteger(value) && value >= 1 && value <= 5), {
      error: "Rate from 1 to 5",
    }),
  comment: z.string().trim().max(500, { error: "Keep it under 500 characters" }).optional(),
});

export async function respondToFix(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["comment", "rating"]);
  const parsed = validateFormData(respondSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  if (!isStatusToken(parsed.data.token)) return formFailure(RULE_MESSAGES.resident_status);
  if (parsed.data.via === "home") await requireOwnPhone(parsed.data.token);
  const fixed = parsed.data.fixed === "yes";
  if (!fixed && (parsed.data.comment ?? "").length < 3) {
    return formFailure(undefined, values, { comment: ["Tell us what is still wrong"] });
  }

  const { error } = await createAdminClient().rpc(
    parsed.data.via === "home" ? "resident_home_respond" : "resident_respond",
    {
      p_token: parsed.data.token,
      p_complaint_id: parsed.data.complaint_id,
      p_fixed: fixed,
      p_rating: (parsed.data.rating ?? null) as number,
      p_comment: parsed.data.comment ?? "",
    },
  );
  if (error) return failure("respondToFix", error, values);
  after(deliverOutboxQuietly);
  const { complaint_id } = parsed.data;
  if (!fixed) after(() => notifyMembersOfComplaint(complaint_id, "complaint_reopened"));
  // Their own page shows the new status at once.
  if (parsed.data.via === "home") revalidatePath(`/home/${parsed.data.token}`);
  return formSuccess(
    fixed ? "Thank you. The complaint is closed." : "Sorry it is not fixed. We have reopened it.",
  );
}
