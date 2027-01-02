import Link from "next/link";
import type { ReactNode } from "react";

import { Badge, Figures, focusRing } from "@/components/ui";
import { getComplaintCounts } from "@/features/complaints/queries";
import { RESIDENT_FEE_STATUS_LABELS, RESIDENT_FEE_STATUS_TONES } from "@/features/fees/options";
import { getUnbilledResidentIds } from "@/features/fees/queries";
import { BedBoard } from "@/features/occupancy/components/BedBoard";
import { getOccupancySnapshot, occupancyPercent } from "@/features/occupancy/queries";
import { cn } from "@/lib/cn";
import { formatPaise } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

import {
  getDashboardMoney,
  getOccupancyTrend,
  getOwedByResident,
  getPartPaid,
  getPendingResidents,
  getRecentActivity,
  getWeeklyComplaints,
} from "../queries";
import type { DashboardRange } from "../range";
import { ActivityPanel, ComplaintsPanel, Panel, PendingPanel } from "./Panels";
import { TrendChart } from "./TrendChart";

const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const formatDay = (value: string) => day.format(new Date(`${value}T00:00:00Z`));

export function SectionHeading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="text-lg font-semibold text-slate-900">
      {children}
    </h2>
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A way to the complaints that are not fixed yet. Nothing at all when there are none. */
export async function TodoSection({ hostelId }: { hostelId: string }) {
  const { open } = await getComplaintCounts(await createClient(), hostelId);
  if (open === 0) return null;
  return (
    <section aria-labelledby="todo-heading" className="space-y-3">
      <SectionHeading id="todo-heading">To Do &amp; important info</SectionHeading>
      <Link
        href="/complaints"
        className={cn(
          "flex min-h-14 items-center justify-between gap-4 panel px-4 py-3 hover:bg-brand-50",
          focusRing,
        )}
      >
        <span>
          <span className="block font-semibold text-slate-900">Complaints</span>{" "}
          <span className="text-sm text-slate-600">{open} not fixed yet</span>
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          className="size-5 shrink-0 text-slate-500"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="m7.5 5 5 5-5 5" />
        </svg>
      </Link>
    </section>
  );
}

/**
 * Beds (E8-T1), from the same views as the occupancy screen, with a board of
 * every one of them: red while rent is pending, green once paid, black while
 * this month has no bill, white empty.
 */
export async function BedSection({ hostelId }: { hostelId: string }) {
  const supabase = await createClient();
  const [snapshot, owed, unbilled] = await Promise.all([
    getOccupancySnapshot(supabase, hostelId),
    getOwedByResident(supabase, hostelId),
    getUnbilledResidentIds(supabase, hostelId),
  ]);
  const occupancy = snapshot.hostel;

  return (
    <section aria-labelledby="occupancy-kpis" className="space-y-3">
      <SectionHeading id="occupancy-kpis">Beds today</SectionHeading>
      {occupancy.totalBeds === 0 ? (
        <p className="panel p-4 text-sm text-slate-600">
          No beds yet.{" "}
          <Link href="/rooms/new" className="tap font-medium text-brand-700 underline">
            Add your first room
          </Link>{" "}
          and occupancy will show here.
        </p>
      ) : (
        <>
          <Figures
            items={[
              { label: "Occupied", value: String(occupancy.occupiedBeds), href: "/occupancy" },
              {
                label: "Vacant",
                value: String(occupancy.vacantBeds),
                note:
                  occupancy.outOfServiceBeds > 0
                    ? `${occupancy.outOfServiceBeds} more out of service`
                    : undefined,
                href: "/occupancy",
              },
              { label: "Total beds", value: String(occupancy.totalBeds), href: "/occupancy" },
              { label: "Occupancy", value: `${occupancyPercent(occupancy)}%`, href: "/occupancy" },
            ]}
          />
          <div className="panel p-4">
            <BedBoard snapshot={snapshot} owed={owed} unbilled={unbilled} />
          </div>
        </>
      )}
    </section>
  );
}

/**
 * Money (E8-T1). Paid follows the range; pending is what is owed today,
 * matching the Fees page. Partial is worded as a share of pending, so nobody
 * adds it on top.
 */
export async function MoneySection({
  hostelId,
  range,
}: {
  hostelId: string;
  range: DashboardRange;
}) {
  const supabase = await createClient();
  const [money, partPaid] = await Promise.all([
    getDashboardMoney(supabase, hostelId, range),
    getPartPaid(supabase, hostelId),
  ]);
  const period = `${formatDay(range.from)} to ${formatDay(range.to)}`;

  return (
    <div>
      <Figures
        items={[
          {
            label: "Paid",
            value: formatPaise(money.collected),
            note: `${count(money.payments, "payment", "payments")}, ${period}`,
            tone: money.collected > 0 ? "paid" : undefined,
          },
          {
            label: "Pending",
            value: formatPaise(money.outstanding),
            note: "owed today, all months",
            href: "/fees?show=pending",
            tone: money.outstanding > 0 ? "late" : undefined,
          },
        ]}
      />
      {partPaid.bills > 0 && (
        <Link
          href="/fees?show=pending"
          className={cn(
            "mt-2 flex min-h-11 items-center gap-3 panel px-3 py-2.5 text-sm text-slate-600 hover:bg-brand-50 md:px-4",
            focusRing,
          )}
        >
          <Badge tone={RESIDENT_FEE_STATUS_TONES.partial}>
            {RESIDENT_FEE_STATUS_LABELS.partial}
          </Badge>{" "}
          <span>
            <span className="font-semibold text-slate-900 tabular-nums">
              {formatPaise(partPaid.left)}
            </span>{" "}
            of the pending money is left on{" "}
            {count(partPaid.bills, "part-paid bill", "part-paid bills")}
          </span>
        </Link>
      )}
    </div>
  );
}

export async function TrendSection({
  hostelId,
  range,
}: {
  hostelId: string;
  range: DashboardRange;
}) {
  const supabase = await createClient();
  const points = await getOccupancyTrend(supabase, hostelId, range);
  return (
    <Panel title={`Occupancy by ${range.granularity}`} id="trend-heading">
      <TrendChart points={points} granularity={range.granularity} />
    </Panel>
  );
}

export async function WorkQueueSection({ hostelId, today }: { hostelId: string; today: string }) {
  const supabase = await createClient();
  const [activity, pending, complaints] = await Promise.all([
    getRecentActivity(supabase, hostelId),
    getPendingResidents(supabase, hostelId),
    getWeeklyComplaints(supabase, hostelId, today),
  ]);
  return (
    <div className="space-y-6">
      <ComplaintsPanel week={complaints} />
      <div className="grid gap-6 lg:grid-cols-2">
        <ActivityPanel items={activity} now={new Date()} />
        <PendingPanel residents={pending.residents} total={pending.total} today={today} />
      </div>
    </div>
  );
}
