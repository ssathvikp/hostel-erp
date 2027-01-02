"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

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

import {
  addressHash,
  forgetSession,
  keepSession,
  requireOwnPhone,
  residentSession,
} from "./session";

/**
 * The resident's side: signing in and choosing a password. They have no
 * account with the sign-in service, so the database checks everything.
 */

const TOO_MANY = "Too many wrong tries. Wait 15 minutes, then try again.";

const PASSWORD_RULES: Record<string, string> = {
  password_short: "Use at least 8 characters.",
  password_long: "That password is too long.",
  password_easy:
    "That is too easy to guess. Do not use only numbers, your name, your username or your phone number.",
};
const RULES: Record<string, string> = {
  setup_dead: "This link no longer works. Ask the hostel office for a new one.",
  resident_link: "This page has stopped working. Sign in again, or ask the hostel office.",
  account_missing: "Your sign-in is turned off. Ask the hostel office.",
};

function refused(action: string, error: { hint?: string; message: string }) {
  const password = error.hint ? PASSWORD_RULES[error.hint] : undefined;
  if (password) return formFailure(undefined, undefined, { password: [password] });
  const rule = error.hint ? RULES[error.hint] : undefined;
  return rule ? formFailure(rule) : unexpectedFailure(action, error);
}

const signInSchema = z.object({
  username: z
    .string({ error: "Enter your username" })
    .trim()
    .min(1, { error: "Enter your username" })
    .max(200, { error: "Enter your username" }),
  password: z
    .string({ error: "Enter your password" })
    .min(1, { error: "Enter your password" })
    .max(200, { error: "That password is too long." }),
});

export async function signInResident(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["username"]);
  const parsed = validateFormData(signInSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const { data, error } = await createAdminClient().rpc("resident_sign_in", {
    p_username: parsed.data.username,
    p_password: parsed.data.password,
    p_address_hash: await addressHash(),
  });
  if (error) return unexpectedFailure("signInResident", error, values);
  const result = data as { status: string; session?: string };
  if (result.status === "locked") return formFailure(TOO_MANY, values);
  if (!result.session) {
    return formFailure(
      "That username and password do not match. Check both, or ask the hostel office for a new set-up link.",
      values,
    );
  }
  redirect(await keepSession(result.session));
}

const newPassword = z
  .string({ error: "Choose a password" })
  .min(1, { error: "Choose a password" })
  .max(200, { error: "That password is too long." });

const setupSchema = z.object({ setup: z.string(), password: newPassword });

/** The first password, or a new one after forgetting it. Signs them in. */
export async function finishSetup(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = validateFormData(setupSchema, formData);
  if (!parsed.ok) return formFailure(undefined, undefined, parsed.fieldErrors);
  if (!isResidentToken(parsed.data.setup)) return formFailure(RULES.setup_dead);
  const { data, error } = await createAdminClient().rpc("resident_finish_setup", {
    p_setup: parsed.data.setup,
    p_password: parsed.data.password,
  });
  if (error) return refused("finishSetup", error);
  redirect(await keepSession(data));
}

const changeSchema = z.object({
  token: z.string(),
  current: z.string().max(200, { error: "That password is too long." }).default(""),
  password: newPassword,
});

/** From their own page: a first password, or another one. */
export async function changePassword(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = validateFormData(changeSchema, formData);
  if (!parsed.ok) return formFailure(undefined, undefined, parsed.fieldErrors);
  const { token, current, password } = parsed.data;
  if (!isResidentToken(token)) return formFailure(RULES.resident_link);
  await requireOwnPhone(token);
  const { data, error } = await createAdminClient().rpc("resident_home_password", {
    p_token: token,
    p_session: await residentSession(),
    p_current: current,
    p_password: password,
  });
  if (error) return refused("changePassword", error);
  const result = data as { status: string; session?: string };
  if (result.status === "locked") return formFailure(TOO_MANY);
  if (result.status === "wrong") {
    return formFailure(undefined, undefined, { current: ["That is not your present password."] });
  }
  // Every phone was signed out, this one too, so it gets a new sign-in.
  if (result.session) redirect(`${await keepSession(result.session)}?view=account&changed=1`);
  revalidatePath(`/home/${token}`);
  return formSuccess("Password saved. Sign in with it from any phone.");
}

export async function signOutResident(): Promise<void> {
  const session = await residentSession();
  if (session) {
    const { error } = await createAdminClient().rpc("resident_sign_out", { p_session: session });
    // Saying "signed out" while the session lives on would be worse.
    if (error) throw error;
  }
  await forgetSession();
  redirect("/resident");
}
