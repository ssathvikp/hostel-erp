import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import {
  AuthorizationError,
  isAuthOutage,
  loadSessionUser,
  SessionUnavailableError,
} from "@/lib/auth/roles";
import type { Database } from "@/types/database";

const USER = { id: "u1", email: "owner@example.test" };
const PROFILE = { full_name: "Asha", role: "owner", hostel_id: null };
const signedIn = { data: { user: USER }, error: null };
const down = { data: { user: null }, error: { status: 500, message: "down" } };
const signedOut = { data: { user: null }, error: { status: 403, message: "no session" } };

function client(answers: unknown[], profile: unknown = { data: PROFILE, error: null }) {
  const getUser = vi.fn();
  for (const answer of answers) getUser.mockResolvedValueOnce(answer);
  const query = { select: () => query, eq: () => query, maybeSingle: async () => profile };
  const fake = { auth: { getUser }, from: () => query };
  return { getUser, client: fake as unknown as SupabaseClient<Database> };
}

describe("a sign-in service that does not answer", () => {
  it("is tried once more, so a short outage goes unnoticed", async () => {
    const { client: supabase, getUser } = client([down, signedIn]);
    await expect(loadSessionUser(supabase)).resolves.toMatchObject({ id: "u1", role: "owner" });
    expect(getUser).toHaveBeenCalledTimes(2);
  });

  it("is an outage, never a sign-out", async () => {
    await expect(loadSessionUser(client([down, down]).client)).rejects.toThrow(
      SessionUnavailableError,
    );
    const noDatabase = client([signedIn], { data: null, error: { message: "down" } });
    await expect(loadSessionUser(noDatabase.client)).rejects.toThrow(SessionUnavailableError);
  });

  it("is answered by every action that answers a refusal, so the form is kept", () => {
    const error = new SessionUnavailableError("down");
    expect(error).toBeInstanceOf(AuthorizationError);
    expect(error.reason).toBe("unavailable");
    expect(error.message).toMatch(/try again/);
  });

  it("still treats an ended session as signed out, without asking twice", async () => {
    const { client: supabase, getUser } = client([signedOut]);
    await expect(loadSessionUser(supabase)).resolves.toBeNull();
    expect(getUser).toHaveBeenCalledTimes(1);
    expect(isAuthOutage(null)).toBe(false);
  });
});
