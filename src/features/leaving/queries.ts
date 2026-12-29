import "server-only";

import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface LeavingNotice {
  id: string;
  residentId: string;
  residentName: string;
  /** The day they move out: the bed is free from this day. */
  leaveOn: string;
  note: string | null;
  toldBy: "resident" | "hostel";
  confirmed: boolean;
}

/** Residents who are about to leave, soonest first; or one resident's notice. */
export async function getLeaving(
  supabase: Supabase,
  hostelId: string,
  residentId?: string,
): Promise<LeavingNotice[]> {
  let query = supabase
    .from("leaving_notices")
    .select("id, resident_id, leave_on, note, told_by, confirmed_at, residents(full_name)")
    .eq("hostel_id", hostelId)
    .is("ended_at", null)
    .order("leave_on")
    .order("created_at");
  if (residentId) query = query.eq("resident_id", residentId);
  const { data, error } = await query;
  if (error) throw error;
  return data.map((row) => ({
    id: row.id,
    residentId: row.resident_id,
    residentName: row.residents.full_name,
    leaveOn: row.leave_on,
    note: row.note,
    toldBy: row.told_by as LeavingNotice["toldBy"],
    confirmed: row.confirmed_at !== null,
  }));
}
