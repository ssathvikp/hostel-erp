import "server-only";

import { fetchAllPages, isPastLastPage } from "@/lib/pagination";
import type { createClient } from "@/lib/supabase/server";
import type { SharingType } from "@/types";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export const ENQUIRY_PAGE_SIZE = 25;

export interface Enquiry {
  id: string;
  name: string;
  phone: string;
  sharing: SharingType | null;
  moveInOn: string | null;
  note: string | null;
  followUpOn: string;
  outcome: "joined" | "lost" | null;
  createdAt: string;
  recordedBy: string | null;
}

const COLUMNS =
  "id, full_name, phone, sharing_type, move_in_on, note, follow_up_on, outcome, created_at, recorded_by_name";

/** Who to call, soonest first; or the closed ones, latest first. Null past the last page. */
export async function getEnquiries(
  supabase: Supabase,
  hostelId: string,
  { closed, page }: { closed: boolean; page: number },
): Promise<{ rows: Enquiry[]; total: number } | null> {
  const from = (page - 1) * ENQUIRY_PAGE_SIZE;
  const query = supabase
    .from("enquiries")
    .select(COLUMNS, { count: "exact" })
    .eq("hostel_id", hostelId);
  const { data, error, count } = await (
    closed
      ? query.not("outcome", "is", null).order("closed_at", { ascending: false })
      : query.is("outcome", null).order("follow_up_on").order("created_at")
  )
    .order("id")
    .range(from, from + ENQUIRY_PAGE_SIZE - 1);
  if (isPastLastPage(error)) return null;
  if (error) throw error;
  return {
    total: count ?? 0,
    rows: data.map((row) => ({
      id: row.id,
      name: row.full_name,
      phone: row.phone,
      sharing: row.sharing_type as SharingType | null,
      moveInOn: row.move_in_on,
      note: row.note,
      followUpOn: row.follow_up_on,
      outcome: row.outcome as Enquiry["outcome"],
      createdAt: row.created_at,
      recordedBy: row.recorded_by_name,
    })),
  };
}

/** Open enquiries whose day to call is today or already past. */
export async function countEnquiriesToCall(
  supabase: Supabase,
  hostelId: string,
  today: string,
): Promise<number> {
  const { count, error } = await supabase
    .from("enquiries")
    .select("id", { count: "exact", head: true })
    .eq("hostel_id", hostelId)
    .is("outcome", null)
    .lte("follow_up_on", today);
  if (error) throw error;
  return count ?? 0;
}

/** What is known of one open enquiry, to start a resident's registration. */
export async function getEnquiryStart(supabase: Supabase, hostelId: string, id: string) {
  const { data, error } = await supabase
    .from("enquiries")
    .select("full_name, phone, move_in_on")
    .eq("hostel_id", hostelId)
    .eq("id", id)
    .is("outcome", null)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** A visitor at the gate who came to ask about a bed. */
export async function getVisitorStart(supabase: Supabase, hostelId: string, id: string) {
  const { data, error } = await supabase
    .from("visitors")
    .select("full_name, phone, note")
    .eq("hostel_id", hostelId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Free beds by the kind of room they are in. */
export async function getFreeBeds(
  supabase: Supabase,
  hostelId: string,
): Promise<Partial<Record<SharingType, number>>> {
  const rooms = await fetchAllPages((from, to) =>
    supabase
      .from("room_inventory")
      .select("sharing_type, available_beds")
      .eq("hostel_id", hostelId)
      .eq("status", "active")
      .gt("available_beds", 0)
      .order("id")
      .range(from, to),
  );
  const free: Partial<Record<SharingType, number>> = {};
  for (const room of rooms) {
    const type = room.sharing_type as SharingType;
    free[type] = (free[type] ?? 0) + (room.available_beds ?? 0);
  }
  return free;
}
