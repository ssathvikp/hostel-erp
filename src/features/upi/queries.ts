import "server-only";

import { isPastLastPage } from "@/lib/pagination";
import type { createClient } from "@/lib/supabase/server";

import { PROOF_BUCKET } from "./proof";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface UpiAccount {
  vpa: string;
  payeeName: string;
  enabled: boolean;
}

export async function getUpiAccount(
  supabase: Supabase,
  hostelId: string,
): Promise<UpiAccount | null> {
  const { data, error } = await supabase
    .from("upi_accounts")
    .select("vpa, payee_name, enabled")
    .eq("hostel_id", hostelId)
    .maybeSingle();
  if (error) throw error;
  return data && { vpa: data.vpa, payeeName: data.payee_name, enabled: data.enabled };
}

/** The last changes to the UPI ID, newest first. Owners only, by RLS. */
export async function getUpiChanges(supabase: Supabase, hostelId: string) {
  const { data, error } = await supabase
    .from("upi_account_changes")
    .select("id, action, old_vpa, new_vpa, changed_by_name, created_at")
    .eq("hostel_id", hostelId)
    .order("created_at", { ascending: false })
    .limit(10);
  if (error) throw error;
  return data;
}

export const CLAIM_PAGE_SIZE = 20;
/** Long enough to look at a screenshot, too short to pass its link around. */
const PROOF_LINK_SECONDS = 5 * 60;

export const CLAIM_STATUSES = ["waiting", "confirmed", "rejected"] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export interface UpiClaim {
  id: string;
  residentId: string;
  residentName: string;
  roomNumber: string | null;
  amount: number;
  paidOn: string;
  reference: string;
  createdAt: string;
  status: ClaimStatus;
  decidedAt: string | null;
  decidedBy: string | null;
  rejectReason: string | null;
  receiptNumber: string | null;
  proofUrl: string | null;
  /** The same screenshot came with another claim. */
  proofReused: boolean;
  /** Paid to a UPI ID that is no longer the hostel's. */
  oldVpa: string | null;
}

/** What residents say they paid; null when the page is past the end. */
export async function getClaims(
  supabase: Supabase,
  hostelId: string,
  { status, page }: { status: ClaimStatus; page: number },
): Promise<{ rows: UpiClaim[]; total: number } | null> {
  const from = (page - 1) * CLAIM_PAGE_SIZE;
  let query = supabase
    .from("upi_claims")
    .select(
      "id, resident_id, amount, paid_on, reference, vpa, proof_path, proof_sha256, status, decided_at, decided_by_name, reject_reason, created_at, residents(full_name), payments(number)",
      { count: "exact" },
    )
    .eq("hostel_id", hostelId)
    .eq("status", status);
  // Waiting: oldest first, so nobody is forgotten. Decided: newest first.
  query =
    status === "waiting"
      ? query.order("created_at", { ascending: true })
      : query.order("decided_at", { ascending: false });
  const [{ data, error, count }, account] = await Promise.all([
    query.order("id").range(from, from + CLAIM_PAGE_SIZE - 1),
    getUpiAccount(supabase, hostelId),
  ]);
  if (isPastLastPage(error)) return null;
  if (error) throw error;
  if (data.length === 0) return { rows: [], total: count ?? 0 };

  const residents = [...new Set(data.map((row) => row.resident_id))];
  const hashes = [...new Set(data.flatMap((row) => row.proof_sha256 ?? []))];
  const paths = data.flatMap((row) => row.proof_path ?? []);
  const [stays, copies, signed] = await Promise.all([
    supabase
      .from("allocations")
      .select("resident_id, rooms(room_number)")
      .eq("hostel_id", hostelId)
      .in("resident_id", residents)
      .is("end_date", null),
    hashes.length > 0
      ? supabase
          .from("upi_claims")
          .select("id, proof_sha256")
          .eq("hostel_id", hostelId)
          .in("proof_sha256", hashes)
      : null,
    paths.length > 0
      ? supabase.storage.from(PROOF_BUCKET).createSignedUrls(paths, PROOF_LINK_SECONDS)
      : null,
  ]);
  if (stays.error) throw stays.error;
  if (copies?.error) throw copies.error;
  if (signed?.error) throw signed.error;

  const rooms = new Map(stays.data.map((stay) => [stay.resident_id, stay.rooms?.room_number]));
  const urls = new Map(signed?.data?.map((file) => [file.path, file.signedUrl]));
  return {
    total: count ?? 0,
    rows: data.map((row) => ({
      id: row.id,
      residentId: row.resident_id,
      residentName: row.residents?.full_name ?? "Resident",
      roomNumber: rooms.get(row.resident_id) ?? null,
      amount: row.amount,
      paidOn: row.paid_on,
      reference: row.reference,
      createdAt: row.created_at,
      status: row.status as ClaimStatus,
      decidedAt: row.decided_at,
      decidedBy: row.decided_by_name,
      rejectReason: row.reject_reason,
      receiptNumber: row.payments?.number ?? null,
      proofUrl: (row.proof_path && urls.get(row.proof_path)) || null,
      proofReused:
        row.proof_sha256 !== null &&
        (copies?.data ?? []).some(
          (copy) => copy.proof_sha256 === row.proof_sha256 && copy.id !== row.id,
        ),
      oldVpa: account && account.vpa !== row.vpa ? row.vpa : null,
    })),
  };
}

export async function countWaitingClaims(supabase: Supabase, hostelId: string): Promise<number> {
  const { count, error } = await supabase
    .from("upi_claims")
    .select("id", { count: "exact", head: true })
    .eq("hostel_id", hostelId)
    .eq("status", "waiting");
  if (error) throw error;
  return count ?? 0;
}

/** Paise each of these residents says they paid that nobody has checked yet. */
export async function getWaitingAmounts(
  supabase: Supabase,
  hostelId: string,
  residentIds: readonly string[],
): Promise<Map<string, number>> {
  const totals = new Map<string, number>();
  if (residentIds.length === 0) return totals;
  const { data, error } = await supabase
    .from("upi_claims")
    .select("resident_id, amount")
    .eq("hostel_id", hostelId)
    .eq("status", "waiting")
    .in("resident_id", [...new Set(residentIds)]);
  if (error) throw error;
  for (const row of data) {
    totals.set(row.resident_id, (totals.get(row.resident_id) ?? 0) + row.amount);
  }
  return totals;
}
