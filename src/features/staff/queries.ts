import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";
import { isResidentToken as isInviteToken } from "@/features/resident-complaints/tokens";

import type { StaffJob } from "./options";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface StaffAccount {
  id: string;
  name: string;
  phone: string | null;
  active: boolean;
}

export interface StaffInvitation {
  id: string;
  name: string;
  email: string;
  expiresAt: string;
  expired: boolean;
}

export interface StaffRecord {
  id: string;
  fullName: string;
  phone: string | null;
  job: StaffJob;
  monthlySalary: number | null;
  joinedOn: string;
  leftOn: string | null;
  notes: string | null;
}

/** Sign-ins, open invitations and payroll records of one hostel. Owner only. */
export async function getStaff(supabase: Supabase, hostelId: string) {
  const [accounts, invitations, records] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, phone, disabled_at")
      .eq("hostel_id", hostelId)
      .eq("role", "staff")
      .order("full_name"),
    supabase
      .from("staff_invitations")
      .select("id, full_name, email, expires_at")
      .eq("hostel_id", hostelId)
      .is("accepted_at", null)
      .is("revoked_at", null)
      .order("created_at"),
    supabase
      .from("staff_records")
      .select("id, full_name, phone, job, monthly_salary, joined_on, left_on, notes")
      .eq("hostel_id", hostelId)
      .order("left_on", { ascending: false, nullsFirst: true })
      .order("full_name"),
  ]);
  if (accounts.error) throw accounts.error;
  if (invitations.error) throw invitations.error;
  if (records.error) throw records.error;

  const now = Date.now();
  return {
    accounts: accounts.data.map((row): StaffAccount => ({
      id: row.id,
      name: row.full_name,
      phone: row.phone,
      active: row.disabled_at === null,
    })),
    invitations: invitations.data.map((row): StaffInvitation => ({
      id: row.id,
      name: row.full_name,
      email: row.email,
      expiresAt: row.expires_at,
      expired: Date.parse(row.expires_at) <= now,
    })),
    records: records.data.map((row): StaffRecord => ({
      id: row.id,
      fullName: row.full_name,
      phone: row.phone,
      job: row.job as StaffJob,
      monthlySalary: row.monthly_salary,
      joinedOn: row.joined_on,
      leftOn: row.left_on,
      notes: row.notes,
    })),
  };
}

export interface OpenInvitation {
  hostel_name: string;
  email: string;
  full_name: string;
}

/** The invitation behind a link, or null when it no longer works. */
export async function getInvitation(token: string): Promise<OpenInvitation | null> {
  if (!isInviteToken(token)) return null;
  const { data, error } = await createAdminClient().rpc("staff_invitation", { p_token: token });
  if (error) throw error;
  return data as unknown as OpenInvitation | null;
}
