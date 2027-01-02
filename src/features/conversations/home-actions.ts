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

import { MESSAGE_MAX_LENGTH } from "./options";
import { checkPhoto, savePhoto } from "./photos";

/**
 * The resident's side, from their own page. The database checks the link on
 * every call.
 */

const LINK_DEAD = "This link no longer works. Ask the hostel office for a new one.";

const RULES: Record<string, string> = {
  resident_link: LINK_DEAD,
  resident_reporting_off:
    "Messages to the office are turned off right now. Please tell the warden or the hostel office.",
  message_body: "Write a message.",
  message_limit: "You have sent many messages today. Please call or visit the hostel office.",
};

const sendSchema = z.object({
  token: z.string(),
  body: z
    .string({ error: "Write a message" })
    .trim()
    .min(1, { error: "Write a message" })
    .max(MESSAGE_MAX_LENGTH, { error: `Keep it under ${MESSAGE_MAX_LENGTH} characters` }),
});

export async function sendFromHome(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["body"]);
  const parsed = validateFormData(sendSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const { token, body } = parsed.data;
  if (!isResidentToken(token)) return formFailure(LINK_DEAD, values);
  await requireOwnPhone(token);
  const checked = await checkPhoto(formData);
  if (!checked.ok) return formFailure(undefined, values, { photo: [checked.error] });

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("resident_home_send", {
    p_token: token,
    p_audience: "office",
    p_session: "",
    p_body: body,
  });
  if (error) {
    const message = error.hint ? RULES[error.hint] : undefined;
    return message
      ? formFailure(message, values)
      : unexpectedFailure("sendFromHome", error, values);
  }
  const sent = data as unknown as { message_id: string; hostel_id: string };
  const saved =
    !checked.photo ||
    (await savePhoto(admin, { ...sent, audience: "office" }, checked.photo, (path) =>
      admin.rpc("resident_home_message_photo", {
        p_token: token,
        p_message_id: sent.message_id,
        p_path: path,
      }),
    ));
  after(() => notifyMembers(sent.hostel_id, "message"));
  revalidatePath(`/home/${token}`);
  return formSuccess(
    saved ? "Sent. The reply will appear here." : "Sent, but the photo could not be saved.",
  );
}
