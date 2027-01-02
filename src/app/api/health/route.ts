import { NextResponse } from "next/server";

import { publicEnv } from "@/lib/env";

/**
 * For an uptime monitor: 200 while the site can reach its database service,
 * 503 when it cannot. Says nothing else, because anyone can open it.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "cache-control": "no-store" };
  try {
    const response = await fetch(`${publicEnv.supabaseUrl}/auth/v1/health`, {
      headers: { apikey: publicEnv.supabaseAnonKey },
      signal: AbortSignal.timeout(5_000),
      cache: "no-store",
    });
    if (response.ok) return NextResponse.json({ ok: true }, { headers });
  } catch {
    // Unreachable or too slow: the same answer either way.
  }
  return NextResponse.json({ ok: false }, { status: 503, headers });
}
