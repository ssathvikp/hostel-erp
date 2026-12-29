import { isAuthRetryableFetchError, type SupabaseClient } from "@supabase/supabase-js";

import { PROFILE_ROLES, type ProfileRole, type Uuid } from "@/types";
import type { Database } from "@/types/database";

/** The signed-in user as the app sees them: auth identity plus profile. */
export interface SessionUser {
  id: Uuid;
  email: string;
  fullName: string;
  role: ProfileRole;
  /** Staff only: the hostel they belong to. */
  hostelId: Uuid | null;
}

export type AuthorizationFailure = "unauthenticated" | "forbidden" | "unavailable";

const FAILURE_MESSAGES: Record<AuthorizationFailure, string> = {
  unauthenticated: "You need to sign in to do that.",
  forbidden: "You do not have permission to do that.",
  unavailable: "The app could not check your sign-in just now. Please try again.",
};

/**
 * Thrown by guards before any database write. Server actions catch it and
 * return a generic message; it never reaches the client as a stack trace.
 */
export class AuthorizationError extends Error {
  constructor(
    readonly reason: AuthorizationFailure,
    options?: ErrorOptions,
  ) {
    super(FAILURE_MESSAGES[reason], options);
    this.name = "AuthorizationError";
  }
}

/**
 * Thrown when nobody can say who is signed in, because the sign-in service or
 * the database did not answer. Not the same as being signed out: the session
 * is still good, so the person should try again, not sign in again. A kind of
 * AuthorizationError, so that every action keeps what was typed.
 */
export class SessionUnavailableError extends AuthorizationError {
  constructor(cause: unknown) {
    super("unavailable", { cause });
    this.name = "SessionUnavailableError";
  }
}

/** A failure of the sign-in service itself, not an answer about the session. */
export function isAuthOutage(error: { status?: number } | null): boolean {
  if (!error) return false;
  return isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500;
}

function isProfileRole(value: string): value is ProfileRole {
  return (PROFILE_ROLES as readonly string[]).includes(value);
}

/**
 * Resolves the user behind a Supabase client. `getUser()` revalidates the
 * token with Supabase Auth (unlike `getSession()`), so the result is safe to
 * authorize on. A user without a readable, valid profile is treated as
 * signed out rather than given a default role. An outage throws instead.
 */
export async function loadSessionUser(
  client: SupabaseClient<Database>,
): Promise<SessionUser | null> {
  let result = await client.auth.getUser();
  // Most outages are a moment long, so one more try hides them.
  if (isAuthOutage(result.error)) result = await client.auth.getUser();
  if (isAuthOutage(result.error)) throw new SessionUnavailableError(result.error);
  const { user } = result.data;
  if (!user) return null;

  const { data: profile, error } = await client
    .from("profiles")
    .select("full_name, role, hostel_id")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw new SessionUnavailableError(error);
  if (!profile || !isProfileRole(profile.role)) return null;

  return {
    id: user.id,
    email: user.email ?? "",
    fullName: profile.full_name,
    role: profile.role,
    hostelId: profile.hostel_id,
  };
}

/** Throws unless `user` is signed in with one of `roles`. */
export function assertRole(user: SessionUser | null, roles: readonly ProfileRole[]): SessionUser {
  if (!user) throw new AuthorizationError("unauthenticated");
  if (!roles.includes(user.role)) throw new AuthorizationError("forbidden");
  return user;
}

/** Platform-admin capability flag. No UI uses it in the MVP (EP-10). */
export function isPlatformAdmin(user: SessionUser | null): boolean {
  return user?.role === "platform_admin";
}
