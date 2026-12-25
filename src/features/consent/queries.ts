import "server-only";

import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface Consent {
  id: string;
  version: string;
  method: "in_person" | "resident_page";
  givenAt: string;
  recordedBy: string | null;
  withdrawnAt: string | null;
}

/** Every consent a resident gave or withdrew, newest first. */
export async function getConsents(
  supabase: Supabase,
  hostelId: string,
  residentId: string,
): Promise<Consent[]> {
  const { data, error } = await supabase
    .from("resident_consents")
    .select("id, notice_version, method, given_at, recorded_by_name, withdrawn_at")
    .eq("hostel_id", hostelId)
    .eq("resident_id", residentId)
    .order("given_at", { ascending: false });
  if (error) throw error;
  return data.map((row) => ({
    id: row.id,
    version: row.notice_version,
    method: row.method as Consent["method"],
    givenAt: row.given_at,
    recordedBy: row.recorded_by_name,
    withdrawnAt: row.withdrawn_at,
  }));
}
