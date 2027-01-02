"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { AuthorizationError } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/session";
import { siteUrl } from "@/lib/payments/config";
import { ruleFailure } from "@/lib/actions";
import { createClient } from "@/lib/supabase/server";
import { formFailure, formSuccess, uuid, validateFormData, type FormState } from "@/lib/validation";

import { usernameName } from "./username";

/** The office's side. The database checks that the resident is in their hostel. */

const MISSING = "That resident could not be found.";
const RULES: Record<string, string> = {
  account_no_bed: "Give them a bed first. The username is made from their room and bed.",
  account_exists: "They already have a username. Refresh the page to see it.",
  account_missing: "Their sign-in is off or missing. Refresh the page.",
};

const schema = z.object({
  resident_id: uuid("Resident"),
  task: z.enum(["create", "link", "on", "off", "username"]),
});

/**
 * Makes the account, a new set-up link, turns it off and on, or brings the
 * username up to date. A set-up link is returned in `values.url` this once:
 * only its hash is kept.
 */
export async function manageResidentAccount(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  try {
    await requireRole(["owner", "staff"]);
  } catch (error) {
    if (error instanceof AuthorizationError) return formFailure(error.message);
    throw error;
  }
  const parsed = validateFormData(schema, formData);
  if (!parsed.ok) return formFailure(MISSING);
  const { resident_id, task } = parsed.data;
  const supabase = await createClient();
  const who = { p_resident_id: resident_id };
  const done = (message: string, values?: Record<string, string>): FormState => {
    revalidatePath(`/residents/${resident_id}`);
    return { ...formSuccess(message), values };
  };
  const failed = (error: { hint?: string; code?: string; message: string }) =>
    error.code === "42501"
      ? formFailure(MISSING)
      : ruleFailure("manageResidentAccount", error, RULES);

  if (task === "on" || task === "off") {
    const { error } = await supabase.rpc("turn_resident_account", { ...who, p_on: task === "on" });
    if (error) return failed(error);
    return done(
      task === "on"
        ? "Sign-in is on again."
        : "Sign-in is off. They are signed out on every phone.",
    );
  }

  let name = "";
  if (task !== "link") {
    const { data, error } = await supabase
      .from("residents")
      .select("full_name")
      .eq("id", resident_id)
      .maybeSingle();
    if (error) return failed(error);
    if (!data) return formFailure(MISSING);
    name = usernameName(data.full_name);
  }
  if (task === "username") {
    const { data, error } = await supabase.rpc("update_resident_username", {
      ...who,
      p_name: name,
    });
    if (error) return failed(error);
    return done("Username updated. Tell them the new one.", { username: data });
  }
  const { data, error } =
    task === "create"
      ? await supabase.rpc("create_resident_account", { ...who, p_name: name })
      : await supabase.rpc("resident_account_setup_link", who);
  if (error) return failed(error);
  return done("Set-up link ready. Send it now: it is shown only once.", {
    url: `${siteUrl()}/resident/setup/${data}`,
  });
}
