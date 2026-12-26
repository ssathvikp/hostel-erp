import type { ReactNode } from "react";

import { isFreeForAll } from "@/features/billing/queries";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

import { SettingsTabs } from "./SettingsTabs";

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const isOwner = user.role === "owner";
  // Nothing to pay means nothing to see under Billing.
  const showBilling = isOwner && !(await isFreeForAll(await createClient()));
  return (
    <>
      <SettingsTabs isOwner={isOwner} showBilling={showBilling} />
      {children}
    </>
  );
}
