import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/shell/PageHeader";
import { Alert, buttonClass } from "@/components/ui";
import { RangeFilter } from "@/features/dashboard/components/RangeFilter";
import {
  AttentionSection,
  BedSection,
  MoneySection,
  SectionHeading,
  TrendSection,
  WorkQueueSection,
} from "@/features/dashboard/components/Sections";
import {
  AttentionSkeleton,
  BedSkeleton,
  FiguresSkeleton,
  PanelSkeleton,
} from "@/features/dashboard/components/Skeletons";
import { parseRange } from "@/features/dashboard/range";
import { requireActiveHostel } from "@/lib/hostels/active";
import { dayLabel as longDay } from "@/lib/days";
import { todayIst } from "@/lib/validation";

export const metadata: Metadata = { title: "Dashboard" };

/**
 * How full the hostel is and how much money is owed (EP-08). Each section
 * streams in behind a skeleton of its own shape.
 */
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // No active hostel yet (new owner, or only a draft): onboarding first (E3-T6).
  const { user, hostel, context } = await requireActiveHostel();
  const firstName = user.fullName.split(/\s+/)[0];
  const today = todayIst();
  const range = parseRange(await searchParams, today);
  const rangeKey = `${range.from}:${range.to}`;

  return (
    <>
      <PageHeader title={hostel.name} description={`Hello ${firstName}. ${longDay(today)}.`} />

      {context.draft && user.role === "owner" && (
        <Alert tone="info" className="mb-6">
          You started setting up <span className="font-medium">{context.draft.name}</span>.{" "}
          <Link href="/onboarding" className="font-medium text-brand-700 underline">
            Finish setup
          </Link>
        </Alert>
      )}

      <div className="mb-6">
        <Suspense fallback={<AttentionSkeleton />}>
          <AttentionSection hostelId={hostel.id} today={today} />
        </Suspense>
      </div>

      {/* The day's jobs, one tap away on a phone; the sidebar covers larger screens. */}
      <nav aria-label="Quick actions" className="mb-4 md:hidden">
        <ul className="grid grid-cols-2 gap-2">
          {[
            { href: "/fees?status=overdue", label: "Collect dues" },
            { href: "/residents/new", label: "New resident" },
            { href: "/messages", label: "Message residents" },
            { href: "/visitors", label: "Visitor at the gate" },
          ].map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className={buttonClass({ variant: "secondary", className: "w-full" })}
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="space-y-8">
        <Suspense fallback={<BedSkeleton />}>
          <BedSection hostelId={hostel.id} />
        </Suspense>
        <section aria-labelledby="money-kpis" className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <SectionHeading id="money-kpis">Money</SectionHeading>
            <RangeFilter key={rangeKey} range={range} today={today} />
          </div>
          {range.error && <Alert tone="error">{range.error} Showing this month instead.</Alert>}
          <Suspense key={`money-${rangeKey}`} fallback={<FiguresSkeleton />}>
            <MoneySection hostelId={hostel.id} range={range} />
          </Suspense>
        </section>
        <Suspense key={`trend-${rangeKey}`} fallback={<PanelSkeleton height="h-60" />}>
          <TrendSection hostelId={hostel.id} range={range} />
        </Suspense>
        <Suspense
          fallback={
            <div className="grid gap-6 lg:grid-cols-2">
              <PanelSkeleton />
              <PanelSkeleton />
            </div>
          }
        >
          <WorkQueueSection hostelId={hostel.id} today={today} />
        </Suspense>
      </div>
    </>
  );
}
