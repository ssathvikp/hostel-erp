import "server-only";

import { createHash, createHmac } from "node:crypto";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { PIN_COOKIE } from "@/features/conversations/queries";
import { serverEnv } from "@/lib/env.server";
import { createAdminClient } from "@/lib/supabase/admin";

/** Who is signed in as a resident on this phone. Only its hash is stored. */
const SESSION_COOKIE = "resident_session";
/** As long as the database keeps a session. */
const SESSION_SECONDS = 30 * 24 * 60 * 60;

const isSession = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{64}$/.test(value);

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/**
 * The key in the page's address while signed in. It works wherever the
 * private link's token does, until the session ends. The secret cannot be
 * worked out from it. The database makes it the same way.
 */
const pageKey = (session: string) => sha256(`page:${session}`).slice(0, 48);

export async function residentSession(): Promise<string> {
  const session = (await cookies()).get(SESSION_COOKIE)?.value;
  return isSession(session) ? session : "";
}

/** Keeps them signed in on this phone. Returns the address of their page. */
export async function keepSession(session: string): Promise<string> {
  (await cookies()).set(SESSION_COOKIE, session, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
  return `/home/${pageKey(session)}`;
}

export async function forgetSession(): Promise<void> {
  const session = await residentSession();
  const jar = await cookies();
  if (session) jar.delete({ name: PIN_COOKIE, path: `/home/${pageKey(session)}` });
  jar.delete(SESSION_COOKIE);
}

export interface HomeAccount {
  /** How the page was opened. "elsewhere" must not be shown anything. */
  via: "link" | "session" | "elsewhere";
  username: string | null;
  password_set_at: string | null;
  /** The privacy notice they agreed to, unless they have withdrawn it. */
  consent: { version: string; given_at: string } | null;
  consent_withdrawn_at: string | null;
}

/** How this page was opened, and the account that goes with it. */
export const getHomeAccount = cache(async (token: string): Promise<HomeAccount | null> => {
  const { data, error } = await createAdminClient().rpc("resident_home_account", {
    p_token: token,
    p_session: await residentSession(),
  });
  if (error) throw error;
  return data as unknown as HomeAccount | null;
});

/**
 * While someone is signed in, the page's address is a key that works only
 * with their cookie. Copied to another phone, it leads to the sign-in page,
 * and so does anything sent with it. Every page and action that takes the
 * resident's token calls this before the database; the private link passes.
 */
export async function requireOwnPhone(token: string): Promise<void> {
  if ((await getHomeAccount(token))?.via === "elsewhere") redirect("/resident");
}

/** The page of whoever is signed in on this phone, if their sign-in still works. */
export async function signedInHome(): Promise<string | null> {
  const session = await residentSession();
  if (!session) return null;
  const token = pageKey(session);
  return (await getHomeAccount(token))?.via === "session" ? `/home/${token}` : null;
}

/**
 * Where a sign-in comes from, as a keyed hash. Vercel sets x-real-ip itself;
 * elsewhere the nearest proxy adds the last forwarded address, and anything
 * before that is the visitor's own claim.
 */
export async function addressHash(): Promise<string> {
  const sent = await headers();
  const address =
    (process.env.VERCEL && sent.get("x-real-ip")) ||
    sent.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "unknown";
  // One home or phone has a whole /64 of IPv6 addresses.
  const place =
    address.includes(":") && !address.includes(".")
      ? address.split(":").slice(0, 4).join(":")
      : address;
  return createHmac("sha256", serverEnv.supabaseServiceRoleKey)
    .update(`resident-sign-in:${place}`)
    .digest("hex");
}
