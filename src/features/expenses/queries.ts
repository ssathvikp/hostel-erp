import "server-only";

import { isPastLastPage } from "@/lib/pagination";
import type { createClient } from "@/lib/supabase/server";

import type { ExpenseMode, SpendingCategory } from "./options";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface SpendingRow {
  category: SpendingCategory;
  entries: number;
  amount: number;
}

/** Money out in a range by category, largest first. Staff never see salaries. */
export async function getSpending(
  supabase: Supabase,
  hostelId: string,
  from: string,
  to: string,
): Promise<{ rows: SpendingRow[]; total: number }> {
  const { data, error } = await supabase.rpc("expense_report", {
    p_hostel_id: hostelId,
    p_from: from,
    p_to: to,
  });
  if (error) throw error;
  const rows = data as SpendingRow[];
  return { rows, total: rows.reduce((sum, row) => sum + row.amount, 0) };
}

export const EXPENSE_PAGE_SIZE = 25;

export interface ExpenseRow {
  id: string;
  category: SpendingCategory;
  amount: number;
  spentOn: string;
  paidTo: string | null;
  mode: ExpenseMode;
  reference: string | null;
  note: string | null;
  recordedBy: string | null;
  voidReason: string | null;
}

/** Recorded expenses in a range, newest first; null when the page is past the end. */
export async function getExpenses(
  supabase: Supabase,
  hostelId: string,
  { from, to, page }: { from: string; to: string; page: number },
): Promise<{ rows: ExpenseRow[]; total: number } | null> {
  const start = (page - 1) * EXPENSE_PAGE_SIZE;
  const { data, error, count } = await supabase
    .from("expenses")
    .select(
      "id, category, amount, spent_on, paid_to, mode, reference, note, recorded_by_name, void_reason, staff_records(full_name)",
      { count: "exact" },
    )
    .eq("hostel_id", hostelId)
    .gte("spent_on", from)
    .lte("spent_on", to)
    .order("spent_on", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id")
    .range(start, start + EXPENSE_PAGE_SIZE - 1);
  if (isPastLastPage(error)) return null;
  if (error) throw error;
  return {
    total: count ?? 0,
    rows: data.map((row) => ({
      id: row.id,
      category: row.category as SpendingCategory,
      amount: row.amount,
      spentOn: row.spent_on,
      paidTo: row.staff_records?.full_name ?? row.paid_to,
      mode: row.mode as ExpenseMode,
      reference: row.reference,
      note: row.note,
      recordedBy: row.recorded_by_name,
      voidReason: row.void_reason,
    })),
  };
}
