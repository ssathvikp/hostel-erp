"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

import { focusRing } from "@/components/ui";
import { cn } from "@/lib/cn";

const TABS = [
  { href: "/settings/hostel", label: "Hostel" },
  { href: "/settings/fees", label: "Fees" },
  { href: "/settings/workers", label: "Workers" },
  { href: "/settings/complaints", label: "Complaints" },
  { href: "/settings/messages", label: "Messages" },
  { href: "/settings/payments", label: "Online payments" },
] as const;

/** Staff accounts and pay, and bulk import, are the owner's alone. */
const OWNER_TABS = [
  { href: "/settings/staff", label: "Staff" },
  { href: "/settings/import", label: "Import" },
] as const;

/** The owner's too (E14-T8), and only while there is something to pay. */
const BILLING_TAB = { href: "/settings/billing", label: "Billing" } as const;

export function SettingsTabs({ isOwner, showBilling }: { isOwner: boolean; showBilling: boolean }) {
  const pathname = usePathname();
  const current = useRef<HTMLAnchorElement>(null);
  // On a phone the tabs scroll sideways: keep the open one in view.
  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);
  const tabs = [...TABS, ...(isOwner ? OWNER_TABS : []), ...(showBilling ? [BILLING_TAB] : [])];
  return (
    <nav
      aria-label="Settings sections"
      className="-mx-4 mb-4 overflow-x-auto border-b border-slate-200 px-4 md:mx-0 md:mb-6 md:px-0"
    >
      <ul className="flex gap-x-5 md:-mb-px md:flex-wrap md:gap-x-6">
        {tabs.map((tab) => {
          const active = pathname.startsWith(tab.href);
          return (
            <li key={tab.href}>
              <Link
                ref={active ? current : undefined}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center border-b-2 px-1 text-sm font-medium whitespace-nowrap md:inline-block md:min-h-0 md:pb-3",
                  focusRing,
                  active
                    ? "border-brand-600 text-brand-700"
                    : "border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900",
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
