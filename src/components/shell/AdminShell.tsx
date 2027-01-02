"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { signOut } from "@/features/auth/actions";
import { cn } from "@/lib/cn";

import { KeyTag } from "./KeyTag";

/** The usual ring is black, so on the dark header it is white. */
const paintRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

const NAV = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/customers", label: "Owners" },
  { href: "/admin/hostels", label: "Hostels" },
  { href: "/admin/billing", label: "Billing" },
  { href: "/admin/audit", label: "Audit log" },
  { href: "/admin/announcements", label: "Announcements" },
  { href: "/admin/requests", label: "Data requests" },
] as const;

/**
 * The platform admin area's own chrome (E10-T2): no hostel switcher, no
 * tenant navigation, and its own name on top so it is obvious where you are.
 */
export function AdminShell({ email, children }: { email: string; children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="min-h-dvh bg-slate-50">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-white px-3 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <header className="bg-slate-900 text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 px-4 py-2 sm:px-6">
          <Link
            href="/admin"
            className={cn(
              "flex min-h-11 items-center gap-2 rounded-md font-semibold md:min-h-0",
              paintRing,
            )}
          >
            <KeyTag className="h-7 w-auto shrink-0" />
            Hostel ERP admin
          </Link>
          {/* On a phone or tablet: a line of its own that scrolls sideways. */}
          <nav
            aria-label="Admin"
            className="order-last -mx-4 w-[calc(100%+2rem)] overflow-x-auto px-4 sm:-mx-6 sm:w-[calc(100%+3rem)] sm:px-6 lg:order-none lg:mx-0 lg:w-auto lg:flex-1 lg:overflow-visible lg:px-0"
          >
            <ul className="flex gap-1 py-1 whitespace-nowrap">
              {NAV.map((item) => {
                const active =
                  item.href === "/admin"
                    ? pathname === "/admin"
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex min-h-11 items-center rounded-md px-3 py-1.5 text-sm font-medium lg:min-h-9",
                        paintRing,
                        active
                          ? "bg-white font-semibold text-slate-900"
                          : "text-slate-200 hover:bg-white/10",
                      )}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="ml-auto flex min-w-0 items-center gap-3 text-sm">
            <span className="max-w-56 truncate text-slate-300 max-sm:hidden">{email}</span>
            <form action={signOut}>
              <button
                type="submit"
                className={cn(
                  "min-h-11 rounded-md px-3 font-medium whitespace-nowrap md:min-h-9 hover:bg-white/10",
                  paintRing,
                )}
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
        {children}
      </main>
    </div>
  );
}
