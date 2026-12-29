import "server-only";

import { AuthorizationError, SessionUnavailableError } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/session";
import type { SessionUser } from "@/lib/auth/roles";
import { getHostelContext, type HostelSummary } from "@/lib/hostels/active";
import { unexpectedFailure } from "@/lib/request-context";
import { createClient } from "@/lib/supabase/server";
import { formFailure, type FormState } from "@/lib/validation";
import type { ProfileRole } from "@/types";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type ActionContext =
  | { ok: true; user: SessionUser; hostel: HostelSummary; supabase: Supabase }
  | { ok: false; state: FormState };

/**
 * What every action inside a hostel needs first: a signed-in user with one
 * of `roles`, and the active hostel from the session (never from the form).
 */
export async function actionContext(
  roles: readonly ProfileRole[],
  values?: Record<string, string>,
): Promise<ActionContext> {
  let user: SessionUser;
  try {
    user = await requireRole(roles);
  } catch (error) {
    if (error instanceof AuthorizationError || error instanceof SessionUnavailableError) {
      return { ok: false, state: formFailure(error.message, values) };
    }
    throw error;
  }
  const { active } = await getHostelContext();
  if (!active) {
    return { ok: false, state: formFailure("Finish setting up your hostel first.", values) };
  }
  return { ok: true, user, hostel: active, supabase: await createClient() };
}

/** Explains a rule the database enforces by its hint; logs anything else. */
export async function ruleFailure(
  action: string,
  error: { hint?: string | null; message: string },
  messages: Record<string, string>,
  values?: Record<string, string>,
): Promise<FormState> {
  const message = error.hint ? messages[error.hint] : undefined;
  return message ? formFailure(message, values) : unexpectedFailure(action, error, values);
}
