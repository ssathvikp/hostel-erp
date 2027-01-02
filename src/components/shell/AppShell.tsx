"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { focusRing, Modal, Spinner } from "@/components/ui";
import { KeyTag } from "@/components/shell/KeyTag";
import { signOut } from "@/features/auth/actions";
import { HostelSwitcher, type SwitcherHostel } from "@/features/hostels/components/HostelSwitcher";
import { cn } from "@/lib/cn";

import { MORE_GROUPS, NAV_GROUPS, TAB_ITEMS } from "./nav";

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
    <span role="status" className="opacity-70">
      <Spinner className="size-4" />
      <span className="sr-only">Loading</span>
    </span>
  );
}

/** The usual ring is black, so on the dark sidebar it is white. */
const paintRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The dark sidebar on large screens, or the white sheet behind "More". */
type Surface = "paint" | "sheet";

function NavLinks({ surface, onNavigate }: { surface: Surface; onNavigate?: () => void }) {
  const pathname = usePathname();
  const painted = surface === "paint";

  return (
    <div className={painted ? "space-y-4" : "space-y-5"}>
      {(painted ? NAV_GROUPS : MORE_GROUPS).map((group, i) => (
        <div key={group.title ?? i}>
          {group.title && (
            <p
              className={cn(
                "text-[0.8125rem]",
                painted ? "px-3 pb-0.5 text-brand-300" : "pb-1.5 text-slate-500",
              )}
              id={`nav-${surface}-${i}`}
            >
              {group.title}
            </p>
          )}
          <ul
            aria-labelledby={group.title && `nav-${surface}-${i}`}
            className={painted ? "space-y-px" : "grid grid-cols-2 gap-1"}
          >
            {group.items.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    // Nothing to load ahead: these pages are built on request.
                    prefetch={false}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 items-center justify-between rounded-md px-3 py-1.5 text-sm lg:min-h-0",
                      painted ? paintRing : focusRing,
                      painted
                        ? active
                          ? "bg-white font-semibold text-brand-800"
                          : "font-medium text-brand-50 hover:bg-white/10"
                        : active
                          ? "bg-brand-800 font-semibold text-white"
                          : "bg-slate-50 font-medium text-slate-800 hover:bg-slate-100",
                    )}
                  >
                    {item.label}
                    <NavPending />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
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

const tabClass = "flex h-14 w-full flex-col items-center justify-center gap-0.5 border-t-2 text-xs";

/** The open tab is marked by a bar, darker ink and weight, not by colour alone. */
const tabState = (active: boolean) =>
  active
    ? "border-brand-600 font-semibold text-slate-900"
    : "border-transparent font-medium text-slate-600";

/** The phone's navigation: the daily sections and everything else, under the thumb. */
function TabBar({ onMore }: { onMore: () => void }) {
  const pathname = usePathname();
  const current = TAB_ITEMS.find((item) =>
    [item.href, ...(item.also ?? [])].some((href) => isActive(pathname, href)),
  );
  return (
    <nav
      aria-label="Main sections"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-300 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
    >
      {/* As wide as their names need: equal sixths cut "Complaints" on a small phone. */}
      <ul className="mx-auto flex max-w-lg *:flex-auto">
        {TAB_ITEMS.map((item) => {
          const active = item === current;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                prefetch={false}
                aria-current={
                  active ? (isActive(pathname, item.href) ? "page" : "true") : undefined
                }
                className={cn(
                  tabClass,
                  focusRing,
                  "focus-visible:-outline-offset-2",
                  tabState(active),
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
              tabState(!current),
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
    <Link
      href="/dashboard"
      className={cn("flex min-h-11 min-w-0 items-center gap-2 rounded-md", paintRing)}
    >
      <KeyTag className="h-7 w-auto shrink-0" />
      <span className="truncate text-lg font-semibold text-white">{name}</span>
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
function UserMenu({ user, surface }: { user: ShellUser; surface: Surface }) {
  const painted = surface === "paint";
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-2 border-t py-3",
        painted ? "border-white/15 pr-3 pl-6" : "border-slate-200",
      )}
    >
      <div className="min-w-0">
        <p
          className={cn("truncate text-sm font-medium", painted ? "text-white" : "text-slate-900")}
        >
          {user.fullName}
        </p>
        <p className={cn("truncate text-xs", painted ? "text-brand-300" : "text-slate-500")}>
          {user.email}
        </p>
      </div>
      <form action={signOut} className="shrink-0">
        <button
          type="submit"
          className={cn(
            "min-h-11 rounded-md px-3 py-1.5 text-sm font-medium lg:min-h-0",
            painted
              ? cn("text-brand-50 hover:bg-white/10", paintRing)
              : cn("text-slate-700 hover:bg-slate-100", focusRing),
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
  // The side menu can be taller than the screen: keep the open page in view.
  const sideNav = useRef<HTMLElement>(null);
  useEffect(() => {
    sideNav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [pathname]);

  return (
    <div className="min-h-dvh bg-slate-50 print:min-h-0 print:bg-white">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-white px-3 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:top-2 focus:left-2 print:hidden"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col bg-brand-800 lg:flex print:hidden">
        <div className="flex h-16 shrink-0 items-center px-6">
          <Brand />
        </div>
        <div className="border-b border-brand-700 pb-3">
          <HostelSwitcher idPrefix="sidebar" painted {...hostels} />
        </div>
        <nav
          ref={sideNav}
          aria-label="Primary"
          className="flex-1 overflow-y-auto px-3 py-4 [scrollbar-color:var(--color-brand-600)_transparent] [scrollbar-width:thin]"
        >
          <NavLinks surface="paint" />
        </nav>
        <UserMenu user={user} surface="paint" />
      </aside>

      {/* Phone top bar */}
      <header className="border-b border-brand-900 sticky top-0 z-30 bg-brand-800 pt-[env(safe-area-inset-top)] lg:hidden print:hidden">
        <div className="flex h-12 items-center px-4">
          <Brand name={activeName} />
        </div>
      </header>

      <TabBar onMore={() => setMoreOpen(true)} />

      <div className="lg:hidden">
        <Modal open={moreOpen} onClose={closeMore} title="More">
          <nav aria-label="More sections">
            <NavLinks surface="sheet" onNavigate={closeMore} />
          </nav>
          <div className="mt-5 border-t border-slate-200 pt-4">
            <HostelSwitcher idPrefix="more" {...hostels} />
          </div>
          <div className="mt-3">
            <UserMenu user={user} surface="sheet" />
          </div>
        </Modal>
      </div>

      <main id="main" className="lg:pl-60 print:pl-0">
        <div className="mx-auto max-w-6xl px-4 pt-4 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:px-6 lg:px-8 lg:py-8 print:max-w-none print:p-0">
          {children}
        </div>
      </main>
    </div>
  );
}
