"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import { focusRing, Modal, Spinner } from "@/components/ui";
import { signOut } from "@/features/auth/actions";
import { HostelSwitcher, type SwitcherHostel } from "@/features/hostels/components/HostelSwitcher";
import { cn } from "@/lib/cn";

import { MORE_ITEMS, NAV_ITEMS, TAB_ITEMS, type NavItem } from "./nav";

/**
 * The standard loading state for pages in the app shell: the link that was
 * followed shows a spinner until the next page is ready, while the current
 * page stays on screen.
 *
 * There is deliberately no route-level loading.tsx under (app). Its Suspense
 * boundary wraps every page, and when a server action revalidates a page
 * inside it, the React build bundled with Next.js 15.5 intermittently never
 * commits the action's transition: the form stays "pending" forever even
 * though the server finished (facebook/react#35518, vercel/next.js#88767).
 * tests/unit/app-structure.test.ts keeps it from coming back.
 */
function NavPending() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span role="status" className="text-slate-400">
      <Spinner className="size-4" />
      <span className="sr-only">Loading</span>
    </span>
  );
}

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLinks({
  items = NAV_ITEMS,
  className = "space-y-1",
  onNavigate,
}: {
  items?: readonly NavItem[];
  className?: string;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();

  return (
    <ul className={className}>
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center justify-between rounded-md px-3 py-2 text-sm font-medium lg:min-h-0",
                focusRing,
                active
                  ? "bg-brand-50 text-brand-700"
                  : "text-slate-700 hover:bg-slate-100 hover:text-slate-900",
              )}
            >
              {item.label}
              <NavPending />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** What a tab shows: its icon, or a spinner while its page is on the way. */
function TabIcon({ path }: { path: string }) {
  const { pending } = useLinkStatus();
  return pending ? <Spinner className="size-6" /> : <Icon path={path} />;
}

function Icon({ path }: { path: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

const tabClass =
  "flex h-14 w-full flex-col items-center justify-center gap-0.5 text-xs font-medium";

/** The phone's navigation: the daily sections and everything else, under the thumb. */
function TabBar({ onMore }: { onMore: () => void }) {
  const pathname = usePathname();
  const onTab = TAB_ITEMS.some((item) => isActive(pathname, item.href));
  return (
    <nav
      aria-label="Main sections"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {TAB_ITEMS.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  tabClass,
                  focusRing,
                  "focus-visible:-outline-offset-2",
                  active ? "text-brand-700" : "text-slate-600",
                )}
              >
                <TabIcon path={item.icon} />
                {item.tab}
              </Link>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={onMore}
            aria-haspopup="dialog"
            className={cn(
              tabClass,
              focusRing,
              "focus-visible:-outline-offset-2",
              onTab ? "text-slate-600" : "text-brand-700",
            )}
          >
            <Icon path="M3.75 6.75h16.5M3.75 12h16.5M3.75 17.25h16.5" />
            More<span className="sr-only">, open navigation</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}

function Brand({ name = "Hostel ERP" }: { name?: string }) {
  return (
    <Link href="/dashboard" className={cn("flex min-w-0 items-center gap-2 rounded-md", focusRing)}>
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-brand-600 text-sm font-bold text-white">
        H
      </span>
      <span className="truncate text-base font-semibold text-slate-900">{name}</span>
    </Link>
  );
}

export interface ShellUser {
  fullName: string;
  email: string;
}

export interface ShellHostels {
  hostels: readonly SwitcherHostel[];
  activeId: string | null;
  draftName: string | null;
  canAddHostel: boolean;
}

/** Signed-in identity and the sign-out control, at the foot of the nav. */
function UserMenu({ user }: { user: ShellUser }) {
  return (
    <div className="border-t border-slate-200 px-3 py-4">
      <div className="px-3">
        <p className="truncate text-sm font-medium text-slate-900">{user.fullName}</p>
        <p className="truncate text-xs text-slate-500">{user.email}</p>
      </div>
      <form action={signOut} className="mt-3">
        <button
          type="submit"
          className={cn(
            "min-h-11 w-full rounded-md px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-100 lg:min-h-0",
            focusRing,
          )}
        >
          Sign out
        </button>
      </form>
    </div>
  );
}

/**
 * Authenticated application chrome. Phones and tablets get the hostel's name
 * on top and a tab bar at the bottom, whose last tab opens a sheet with the
 * rest; screens from `lg` up get a fixed sidebar.
 */
export function AppShell({
  user,
  hostels,
  children,
}: {
  user: ShellUser;
  hostels: ShellHostels;
  children: ReactNode;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const closeMore = useCallback(() => setMoreOpen(false), []);
  const pathname = usePathname();
  const activeName = hostels.hostels.find((hostel) => hostel.id === hostels.activeId)?.name;

  // Close the sheet whenever the route changes.
  useEffect(() => setMoreOpen(false), [pathname]);

  return (
    <div className="min-h-dvh bg-slate-50 print:min-h-0 print:bg-white">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-white px-3 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2 print:hidden"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex print:hidden">
        <div className="flex h-16 items-center px-5">
          <Brand />
        </div>
        <div className="border-b border-slate-200 pb-4">
          <HostelSwitcher idPrefix="sidebar" {...hostels} />
        </div>
        <nav aria-label="Primary" className="flex-1 overflow-y-auto px-3 py-4">
          <NavLinks />
        </nav>
        <UserMenu user={user} />
      </aside>

      {/* Phone top bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white pt-[env(safe-area-inset-top)] lg:hidden print:hidden">
        <div className="flex h-12 items-center px-4">
          <Brand name={activeName} />
        </div>
      </header>

      <TabBar onMore={() => setMoreOpen(true)} />

      <div className="lg:hidden">
        <Modal open={moreOpen} onClose={closeMore} title="More">
          <nav aria-label="More sections">
            <NavLinks
              items={MORE_ITEMS}
              className="grid grid-cols-2 gap-1"
              onNavigate={closeMore}
            />
          </nav>
          <div className="mt-4 border-t border-slate-200 pt-4">
            <HostelSwitcher idPrefix="more" {...hostels} />
          </div>
          <div className="mt-4">
            <UserMenu user={user} />
          </div>
        </Modal>
      </div>

      <main id="main" className="lg:pl-64 print:pl-0">
        <div className="mx-auto max-w-6xl px-4 pt-4 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:px-6 lg:px-8 lg:py-8 print:max-w-none print:p-0">
          {children}
        </div>
      </main>
    </div>
  );
}
