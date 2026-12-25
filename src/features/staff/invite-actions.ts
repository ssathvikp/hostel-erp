"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { TERMS_VERSION } from "@/lib/legal";
import { logUnexpected, unexpectedFailure } from "@/lib/request-context";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { formFailure, validateFormData, type FormState } from "@/lib/validation";
import { newPassword } from "@/lib/validation/schemas";

import { getInvitation } from "./queries";

const DEAD = "This invitation no longer works. Ask the hostel owner for a new one.";

const acceptSchema = z.object({
  token: z.string(),
  password: newPassword,
  terms: z.literal("on", { error: "Agree to the terms of service to continue" }),
});

/**
 * Makes the staff account for an invitation and signs it in. The email comes
 * from the invitation, never the form. If the invitation was used or
 * cancelled in the meantime, the new account is removed again.
 */
export async function acceptInvitation(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = validateFormData(acceptSchema, formData);
  if (!parsed.ok) return formFailure(undefined, undefined, parsed.fieldErrors);
  const { token, password } = parsed.data;
  const invitation = await getInvitation(token);
  if (!invitation) return formFailure(DEAD);

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email: invitation.email,
    password,
    email_confirm: true,
    user_metadata: { full_name: invitation.full_name, terms_version: TERMS_VERSION },
  });
  if (error) {
    if (error.code === "email_exists") {
      return formFailure(
        `${invitation.email} already has a Hostel ERP account. Ask the owner to invite you with another email.`,
      );
    }
    if (error.code === "weak_password") {
      return formFailure(undefined, undefined, { password: ["Choose a stronger password"] });
    }
    return unexpectedFailure("acceptInvitation", error);
  }

  const { error: joinError } = await admin.rpc("accept_staff_invitation", {
    p_token: token,
    p_user_id: data.user.id,
  });
  if (joinError) {
    const { error: undoError } = await admin.auth.admin.deleteUser(data.user.id);
    if (undoError) await logUnexpected("acceptInvitation:undo", undoError);
    if (joinError.hint === "invitation_not_found") return formFailure(DEAD);
    if (joinError.hint === "plan_limit_staff") {
      return formFailure("The hostel's plan has no room for more staff. Tell the owner.");
    }
    return unexpectedFailure("acceptInvitation", joinError);
  }

  const { error: signInError } = await (
    await createClient()
  ).auth.signInWithPassword({ email: invitation.email, password });
  redirect(signInError ? "/login" : "/dashboard");
}
