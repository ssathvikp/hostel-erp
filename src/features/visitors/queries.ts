import "server-only";

import { isPastLastPage } from "@/lib/pagination";
import type { createClient } from "@/lib/supabase/server";

import type { VisitorPurpose } from "./options";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export const VISITOR_PAGE_SIZE = 25;

export interface VisitorRow {
  id: string;
  name: string;
  phone: string;
  purpose: VisitorPurpose;
  visiting: { id: string; name: string } | null;
  vehicle: string | null;
  note: string | null;
  cameAt: string;
  leftAt: string | null;
  recordedBy: string | null;
}

/** The register, newest first, or only who is inside now; null past the last page. */
export async function getVisitors(
  supabase: Supabase,
  hostelId: string,
  { inside, page }: { inside: boolean; page: number },
): Promise<{ rows: VisitorRow[]; total: number } | null> {
  const from = (page - 1) * VISITOR_PAGE_SIZE;
  let query = supabase
    .from("visitors")
    .select(
      "id, full_name, phone, purpose, vehicle_number, note, came_at, left_at, recorded_by_name, residents(id, full_name)",
      { count: "exact" },
    )
    .eq("hostel_id", hostelId);
  if (inside) query = query.is("left_at", null);
  const { data, error, count } = await query
    .order("came_at", { ascending: false })
    .order("id")
    .range(from, from + VISITOR_PAGE_SIZE - 1);
  if (isPastLastPage(error)) return null;
  if (error) throw error;
  return {
    total: count ?? 0,
    rows: data.map((row) => ({
      id: row.id,
      name: row.full_name,
      phone: row.phone,
      purpose: row.purpose as VisitorPurpose,
      visiting: row.residents && { id: row.residents.id, name: row.residents.full_name },
      vehicle: row.vehicle_number,
      note: row.note,
      cameAt: row.came_at,
      leftAt: row.left_at,
      recordedBy: row.recorded_by_name,
    })),
  };
}
