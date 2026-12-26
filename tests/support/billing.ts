import type { Client } from "./supabase";

/**
 * Turns "free for everyone" on or off (billing_settings.free_for_all) and
 * returns what it was, so a test can put it back. Database test files run one
 * at a time, so nothing else sees the change.
 */
export async function setFreeForAll(admin: Client, on: boolean): Promise<boolean> {
  const { data: before, error } = await admin
    .from("billing_settings")
    .select("free_for_all")
    .single();
  if (error) throw error;
  const saved = await admin.from("billing_settings").update({ free_for_all: on }).eq("id", true);
  if (saved.error) throw saved.error;
  return before.free_for_all;
}
