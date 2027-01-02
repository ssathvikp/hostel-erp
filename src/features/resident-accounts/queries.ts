import "server-only";

import { isResidentToken } from "@/features/resident-complaints/tokens";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export interface ResidentAccount {
  username: string;
  has_password: boolean;
  password_set_at: string | null;
  /** When the set-up link that is waiting to be used stops working. */
  setup_expires_at: string | null;
  is_on: boolean;
  last_sign_in_at: string | null;
  room_number: string | null;
  bed_label: string | null;
}

/** For the office. Null when the resident has no account yet. */
export async function getResidentAccount(residentId: string): Promise<ResidentAccount | null> {
  const { data, error } = await (
    await createClient()
  ).rpc("resident_account", { p_resident_id: residentId });
  if (error) throw error;
  return data as unknown as ResidentAccount | null;
}

export interface ResidentSetup {
  username: string;
  hostel_name: string;
  resident_name: string;
}

/** Who a set-up link is for, or null if it was used, replaced or is too old. */
export async function getResidentSetup(setup: string): Promise<ResidentSetup | null> {
  if (!isResidentToken(setup)) return null;
  const { data, error } = await createAdminClient().rpc("resident_setup", { p_setup: setup });
  if (error) throw error;
  return data as unknown as ResidentSetup | null;
}
