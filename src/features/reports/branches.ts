import type { createClient } from "@/lib/supabase/server";
import { toCsv } from "@/lib/csv";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface BranchRow {
  hostel_id: string;
  hostel_name: string;
  total_beds: number;
  occupied_beds: number;
  vacant_beds: number;
  billed: number;
  collected: number;
  outstanding: number;
  overdue: number;
  spent: number;
  open_complaints: number;
  overdue_complaints: number;
}

const SUMMED = [
  "total_beds",
  "occupied_beds",
  "vacant_beds",
  "billed",
  "collected",
  "outstanding",
  "overdue",
  "spent",
  "open_complaints",
  "overdue_complaints",
] as const;

export function totalOf(rows: readonly BranchRow[]): BranchRow {
  const total = { hostel_id: "total", hostel_name: "Total" } as BranchRow;
  for (const key of SUMMED) total[key] = rows.reduce((sum, row) => sum + row[key], 0);
  return total;
}

/** One row per active hostel the signed-in owner has, and their total. */
export async function getBranchReport(
  supabase: Supabase,
  from: string,
  to: string,
): Promise<{ rows: BranchRow[]; total: BranchRow }> {
  const { data, error } = await supabase.rpc("branch_report", { p_from: from, p_to: to });
  if (error) throw error;
  const rows = data as BranchRow[];
  return { rows, total: totalOf(rows) };
}

const rupeesOf = (paise: number) => (paise / 100).toFixed(2);

export function branchCsv(rows: readonly BranchRow[]): string {
  return toCsv([
    [
      "Hostel",
      "Beds",
      "Beds filled",
      "Billed",
      "Collected",
      "Still due",
      "Overdue",
      "Spent",
      "Left over",
      "Open complaints",
      "Late complaints",
    ],
    ...rows.map((row) => [
      row.hostel_name,
      String(row.total_beds),
      String(row.occupied_beds),
      rupeesOf(row.billed),
      rupeesOf(row.collected),
      rupeesOf(row.outstanding),
      rupeesOf(row.overdue),
      rupeesOf(row.spent),
      rupeesOf(row.collected - row.spent),
      String(row.open_complaints),
      String(row.overdue_complaints),
    ]),
  ]);
}
