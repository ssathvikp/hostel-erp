import "server-only";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { deliverOutboxQuietly } from "@/lib/outbox/deliver";

/**
 * After money changes. Fees, residents, rooms, the dashboard, reports and the
 * resident's own page all show it, so every page is read again.
 */
export function revalidateMoney() {
  revalidatePath("/", "layout");
  // Money received may have queued a receipt or a warning email: send it now.
  after(deliverOutboxQuietly);
}
