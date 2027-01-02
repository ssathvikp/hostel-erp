import "server-only";

import type { AllocationEventAction } from "@/features/allocations/options";
import { getResidentFeeStatuses } from "@/features/fees/queries";
import { addDays, isoWeekday } from "@/lib/days";
import { fetchAllPages } from "@/lib/pagination";
import type { createClient } from "@/lib/supabase/server";
import type { PaymentMode } from "@/types";

import type { DashboardRange } from "./range";

type Supabase = Awaited<ReturnType<typeof createClient>>;

// ---------------------------------------------------------------------------
// Money for the range (E8-T1, E8-T4)
// ---------------------------------------------------------------------------

export interface DashboardMoney {
  /** Live payments received in the range. */
  collected: number;
  payments: number;
  /** Still owed today, whatever the range; matches the Fees page. */
  outstanding: number;
}

export async function getDashboardMoney(
  supabase: Supabase,
  hostelId: string,
  range: DashboardRange,
): Promise<DashboardMoney> {
  const { data, error } = await supabase.rpc("dashboard_money", {
    p_hostel_id: hostelId,
    p_from: range.from,
    p_to: range.to,
  });
  if (error) throw error;
  const row = data?.[0];
  return {
    collected: row?.collected ?? 0,
    payments: row?.payments ?? 0,
    outstanding: row?.outstanding ?? 0,
  };
}

export interface PartPaid {
  bills: number;
  /** What is left on those bills, in paise. Part of `outstanding`, never on top of it. */
  left: number;
}

/** Bills with some money in and some still to come: "Partial pending" on the Fees page. */
export async function getPartPaid(supabase: Supabase, hostelId: string): Promise<PartPaid> {
  const rows = await fetchAllPages((from, to) =>
    supabase
      .from("invoice_balances")
      .select("id, balance")
      .eq("hostel_id", hostelId)
      .eq("status", "issued")
      .gt("paid", 0)
      .gt("balance", 0)
      .order("id")
      .range(from, to),
  );
  return { bills: rows.length, left: rows.reduce((sum, row) => sum + (row.balance ?? 0), 0) };
}

// ---------------------------------------------------------------------------
// Complaints this week
// ---------------------------------------------------------------------------

export interface WeeklyComplaints {
  /** Since Monday, India time. */
  raised: number;
  finished: number;
  /** Not finished yet, whenever they were raised; matches the Complaints page. */
  inProgress: number;
}

export async function getWeeklyComplaints(
  supabase: Supabase,
  hostelId: string,
  today: string,
): Promise<WeeklyComplaints> {
  const monday = `${addDays(today, 1 - isoWeekday(today))}T00:00:00+05:30`;
  const complaints = () =>
    supabase
      .from("complaints")
      .select("id", { count: "exact", head: true })
      .eq("hostel_id", hostelId);
  const [raised, finished, inProgress] = await Promise.all([
    complaints().gte("created_at", monday),
    complaints().in("status", ["resolved", "closed"]).gte("resolved_at", monday),
    complaints().not("status", "in", "(resolved,closed)"),
  ]);
  for (const result of [raised, finished, inProgress]) if (result.error) throw result.error;
  return {
    raised: raised.count ?? 0,
    finished: finished.count ?? 0,
    inProgress: inProgress.count ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Occupancy trend (E8-T2)
// ---------------------------------------------------------------------------

export interface TrendPoint {
  /** Day, or first day of the month. */
  bucket: string;
  days: number;
  totalBeds: number;
  occupiedBeds: number;
  percent: number;
}

export async function getOccupancyTrend(
  supabase: Supabase,
  hostelId: string,
  range: DashboardRange,
): Promise<TrendPoint[]> {
  const { data, error } = await supabase.rpc("occupancy_trend", {
    p_hostel_id: hostelId,
    p_from: range.from,
    p_to: range.to,
    p_granularity: range.granularity,
  });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    bucket: row.bucket,
    days: row.days,
    totalBeds: Number(row.total_beds),
    occupiedBeds: Number(row.occupied_beds),
    percent: Number(row.occupancy_percent),
  }));
}

// ---------------------------------------------------------------------------
// Recent activity (E8-T3)
// ---------------------------------------------------------------------------

export type ActivityItem =
  | {
      kind: "allocation";
      id: string;
      at: string;
      action: AllocationEventAction;
      residentId: string;
      residentName: string;
      bedLabel: string;
    }
  | {
      kind: "payment";
      id: string;
      at: string;
      amount: number;
      mode: PaymentMode;
      /** A cheque the bank has not cleared: not money received yet. */
      uncleared: boolean;
      invoiceId: string;
      residentId: string;
      residentName: string;
    };

/** The latest allocation changes and payments, newest first. */
export async function getRecentActivity(
  supabase: Supabase,
  hostelId: string,
  limit = 8,
): Promise<ActivityItem[]> {
  const [{ data: events, error }, { data: payments, error: paymentsError }] = await Promise.all([
    supabase
      .from("allocation_events")
      .select(
        "id, action, created_at, resident_id, residents!allocation_events_resident_fkey(full_name), beds!allocation_events_bed_fkey(bed_label)",
      )
      .eq("hostel_id", hostelId)
      .order("created_at", { ascending: false })
      .limit(limit),
    supabase
      .from("payments")
      .select(
        "id, amount, mode, cleared_on, created_at, invoice_id, invoices!payments_invoice_fkey(resident_id, residents!invoices_resident_fkey(full_name))",
      )
      .eq("hostel_id", hostelId)
      .is("voided_at", null)
      .order("created_at", { ascending: false })
      .limit(limit),
  ]);
  if (error) throw error;
  if (paymentsError) throw paymentsError;

  const items: ActivityItem[] = [
    ...(events ?? []).map((event): ActivityItem => ({
      kind: "allocation",
      id: `event-${event.id}`,
      at: event.created_at,
      action: event.action as AllocationEventAction,
      residentId: event.resident_id,
      residentName: event.residents?.full_name ?? "",
      bedLabel: event.beds?.bed_label ?? "",
    })),
    ...(payments ?? []).map((payment): ActivityItem => ({
      kind: "payment",
      id: `payment-${payment.id}`,
      at: payment.created_at,
      amount: payment.amount,
      mode: payment.mode as PaymentMode,
      uncleared: payment.mode === "cheque" && payment.cleared_on === null,
      invoiceId: payment.invoice_id,
      residentId: payment.invoices?.resident_id ?? "",
      residentName: payment.invoices?.residents?.full_name ?? "",
    })),
  ];
  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

// ---------------------------------------------------------------------------
// Who still has to pay (E8-T3)
// ---------------------------------------------------------------------------

export interface PendingResident {
  residentId: string;
  name: string;
  phone: string;
  pending: number;
  /** Some money is in on a bill that is not fully paid. */
  partPaid: boolean;
  /** The oldest due date that has passed; null when nothing is late yet. */
  lateSince: string | null;
}

/** What each resident who has ever been billed still owes, in paise; 0 once all is paid. */
export async function getOwedByResident(
  supabase: Supabase,
  hostelId: string,
): Promise<Map<string, number>> {
  const rows = await fetchAllPages((from, to) =>
    supabase
      .from("resident_balances")
      .select("resident_id, outstanding")
      .eq("hostel_id", hostelId)
      .order("resident_id")
      .range(from, to),
  );
  return new Map(rows.map((row) => [row.resident_id!, row.outstanding ?? 0]));
}

/** Residents who still owe money, longest late first, and how many there are in all. */
export async function getPendingResidents(
  supabase: Supabase,
  hostelId: string,
  limit = 8,
): Promise<{ residents: PendingResident[]; total: number }> {
  const {
    data: balances,
    count,
    error,
  } = await supabase
    .from("resident_balances")
    .select("resident_id, outstanding, oldest_overdue_due_date", { count: "exact" })
    .eq("hostel_id", hostelId)
    .gt("outstanding", 0)
    .order("oldest_overdue_due_date", { nullsFirst: false })
    .order("outstanding", { ascending: false })
    .limit(limit);
  if (error) throw error;
  if (!balances?.length) return { residents: [], total: 0 };

  const ids = balances.map((row) => row.resident_id!);
  const [{ data: residents, error: residentsError }, statuses] = await Promise.all([
    supabase
      .from("residents")
      .select("id, full_name, phone")
      .eq("hostel_id", hostelId)
      .in("id", ids),
    getResidentFeeStatuses(supabase, hostelId, ids),
  ]);
  if (residentsError) throw residentsError;
  const byId = new Map((residents ?? []).map((resident) => [resident.id, resident]));

  return {
    residents: balances.map((row) => ({
      residentId: row.resident_id!,
      name: byId.get(row.resident_id!)?.full_name ?? "",
      phone: byId.get(row.resident_id!)?.phone ?? "",
      pending: row.outstanding ?? 0,
      partPaid: statuses.get(row.resident_id!) === "partial",
      lateSince: row.oldest_overdue_due_date,
    })),
    total: count ?? balances.length,
  };
}
