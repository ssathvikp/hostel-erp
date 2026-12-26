import { setFreeForAll } from "../support/billing";
import { adminClient } from "../support/supabase";

/** Charging is on during the browser tests; the switch is put back at the end. */
export default async function globalSetup() {
  const admin = adminClient();
  const wasFree = await setFreeForAll(admin, false);
  return async () => {
    await setFreeForAll(admin, wasFree);
  };
}
