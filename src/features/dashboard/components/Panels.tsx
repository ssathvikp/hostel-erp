import Link from "next/link";
import type { ReactNode } from "react";

import { Badge, focusRing, PhoneLink } from "@/components/ui";
import { ALLOCATION_EVENT_LABELS, ALLOCATION_EVENT_TONES } from "@/features/allocations/options";
import {
  PAYMENT_MODE_LABELS,
  RESIDENT_FEE_STATUS_LABELS,
  RESIDENT_FEE_STATUS_TONES,
} from "@/features/fees/options";
import { cn } from "@/lib/cn";
import { daysBetween, formatPaise } from "@/lib/money";

import type { ActivityItem, PendingResident, WeeklyComplaints } from "../queries";

const relative = new Intl.RelativeTimeFormat("en-IN", { numeric: "auto" });

/** "5 minutes ago", "yesterday", "3 days ago". */
export function timeAgo(at: string, now: Date = new Date()): string {
  const seconds = Math.round((new Date(at).getTime() - now.getTime()) / 1000);
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 31_536_000],
    ["month", 2_592_000],
    ["week", 604_800],
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
  ];
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return "just now";
}

export function Panel({
  title,
  id,
  action,
  children,
}: {
  title: string;
  id: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="panel p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id={id} className="text-lg font-semibold text-slate-900">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Latest allocations, moves and payments (E8-T3). */
export function ActivityPanel({ items, now }: { items: readonly ActivityItem[]; now: Date }) {
  return (
    <Panel title="Recent activity" id="activity-heading">
      {items.length === 0 ? (
        <p className="text-sm text-slate-600">
          Nothing yet. Allocations, moves and payments appear here as they are recorded.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((item) => (
            <li
              key={item.id}
              className="relative flex items-start justify-between gap-3 py-3 text-sm md:py-2.5"
            >
              <div className="min-w-0">
                {item.kind === "allocation" ? (
                  <>
                    <Badge tone={ALLOCATION_EVENT_TONES[item.action]}>
                      {ALLOCATION_EVENT_LABELS[item.action]}
                    </Badge>{" "}
                    <Link
                      href={`/residents/${item.residentId}`}
                      className="after:absolute after:inset-0 font-medium text-brand-700 hover:underline"
                    >
                      {item.residentName}
                    </Link>{" "}
                    <span className="text-slate-600">bed {item.bedLabel}</span>
                  </>
                ) : (
                  <>
                    <Badge tone={item.uncleared ? "neutral" : "paid"}>
                      {item.uncleared ? "Cheque" : "Payment"}
                    </Badge>{" "}
                    <Link
                      href={`/fees/${item.invoiceId}`}
                      className="after:absolute after:inset-0 font-medium text-brand-700 hover:underline"
                    >
                      {formatPaise(item.amount)} from {item.residentName}
                    </Link>{" "}
                    <span className="text-slate-600">
                      {item.uncleared ? "not cleared yet" : PAYMENT_MODE_LABELS[item.mode]}
                    </span>
                  </>
                )}
              </div>
              <time dateTime={item.at} className="shrink-0 text-xs text-slate-500">
                {timeAgo(item.at, now)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** A link beside a panel's title: looks small, but takes a thumb on a phone. */
const headerLink = "tap text-sm font-medium text-brand-700 hover:underline";

/** Who still has to pay, and how late they are (E8-T3). */
export function PendingPanel({
  residents,
  total,
  today,
}: {
  residents: readonly PendingResident[];
  total: number;
  today: string;
}) {
  return (
    <Panel
      title="Pending payments"
      id="pending-heading"
      action={
        total > 0 ? (
          <Link href="/fees?show=pending" className={headerLink}>
            View all {total}
          </Link>
        ) : undefined
      }
    >
      {residents.length === 0 ? (
        <p className="text-sm text-slate-600">Nothing is pending.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {residents.map((resident) => {
            const late = resident.lateSince ? daysBetween(resident.lateSince, today) : 0;
            return (
              <li
                key={resident.residentId}
                className="relative flex items-center justify-between gap-3 py-3 text-sm md:py-2.5"
              >
                <div className="min-w-0">
                  <Link
                    href={`/residents/${resident.residentId}`}
                    className="after:absolute after:inset-0 font-medium text-brand-700 hover:underline"
                  >
                    {resident.name}
                  </Link>
                  {resident.partPaid && (
                    <>
                      {" "}
                      <Badge tone={RESIDENT_FEE_STATUS_TONES.partial}>
                        {RESIDENT_FEE_STATUS_LABELS.partial}
                      </Badge>
                    </>
                  )}
                  <PhoneLink
                    phone={resident.phone}
                    className="z-1 block w-fit py-1 text-sm text-slate-600 md:py-0 md:text-xs"
                  />
                </div>
                <div className="text-right">
                  <p className="font-semibold text-red-700 tabular-nums">
                    {formatPaise(resident.pending)}
                  </p>
                  {late > 0 && (
                    <p className="text-xs text-slate-600">
                      {late} {late === 1 ? "day" : "days"} late
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/** The week's complaints, Monday to today, and what is still being worked on. */
export function ComplaintsPanel({ week }: { week: WeeklyComplaints }) {
  const items = [
    { label: "Raised this week", value: week.raised, href: "/complaints" },
    { label: "In progress now", value: week.inProgress, href: "/complaints?show=progress" },
    { label: "Finished this week", value: week.finished, href: "/complaints?show=finished" },
  ];
  return (
    <Panel
      title="Weekly complaints"
      id="complaints-heading"
      action={
        <Link href="/complaints/new" className={headerLink}>
          Raise complaint
        </Link>
      }
    >
      {items.every((item) => item.value === 0) ? (
        <p className="text-sm text-slate-600">No complaints this week, and none in progress.</p>
      ) : (
        <ul className="grid grid-cols-3 gap-2 md:gap-3">
          {items.map((item) => (
            <li key={item.label}>
              <Link
                href={item.href}
                className={cn(
                  "flex h-full flex-col justify-between rounded-md bg-slate-50 p-3 hover:bg-brand-50",
                  focusRing,
                )}
              >
                <span className="text-xs text-slate-600 md:text-sm">{item.label}</span>{" "}
                <span className="text-xl font-semibold text-slate-900 tabular-nums">
                  {item.value}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
