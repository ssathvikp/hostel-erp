import Link from "next/link";
import type { ReactNode } from "react";

import { Figures } from "@/components/ui";
import {
  countOverdueComplaints,
  getComplaintCounts,
  getNewComplaints,
} from "@/features/complaints/queries";
import { BedBoard } from "@/features/occupancy/components/BedBoard";
import { getOccupancySnapshot, occupancyPercent } from "@/features/occupancy/queries";
import { countWaitingThreads } from "@/features/conversations/queries";
import { countEnquiriesToCall } from "@/features/enquiries/queries";
import { getLeaving } from "@/features/leaving/queries";
import { getAttendanceSheet } from "@/features/staff-attendance/queries";
import { countWaitingClaims } from "@/features/upi/queries";
import { cn } from "@/lib/cn";
import { formatPaise } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

import {
  getDashboardMoney,
  getOccupancyTrend,
  getOverdueResidentIds,
  getOverdueResidents,
  getRecentActivity,
} from "../queries";
import type { DashboardRange } from "../range";
import { ActivityPanel, ComplaintsPanel, OverduePanel, Panel, timeAgo } from "./Panels";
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

const NEWEST_SHOWN = 3;

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * What is waiting for the owner or staff, and nothing else. Each line opens
 * the list it counts.
 */
export async function AttentionSection({ hostelId, today }: { hostelId: string; today: string }) {
  const supabase = await createClient();
  const [claims, complaints, late, messages, attendance, leaving, calls] = await Promise.all([
    countWaitingClaims(supabase, hostelId),
    getNewComplaints(supabase, hostelId, NEWEST_SHOWN),
    countOverdueComplaints(supabase, hostelId),
    countWaitingThreads(supabase, hostelId),
    getAttendanceSheet(supabase, hostelId, today),
    getLeaving(supabase, hostelId),
    countEnquiriesToCall(supabase, hostelId, today),
  ]);
  const unmarked = attendance.length > 0 && attendance.every((row) => row.status === null);
  const toConfirm = leaving.filter((notice) => !notice.confirmed).length;
  const dueOut = leaving.filter((notice) => notice.confirmed && notice.leaveOn <= today).length;
  const now = new Date();
  const lines = [
    claims > 0 && {
      n: claims,
      label: claims === 1 ? "UPI payment to confirm" : "UPI payments to confirm",
      href: "/fees/upi",
    },
    complaints.total > 0 && {
      n: complaints.total,
      label: complaints.total === 1 ? "new complaint" : "new complaints",
      href: "/complaints?status=new",
      newest: complaints.rows,
    },
    late > 0 && {
      n: late,
      label: late === 1 ? "complaint past its target" : "complaints past their target",
      href: "/complaints?overdue=1",
      late: true,
    },
    messages > 0 && {
      n: messages,
      label: messages === 1 ? "resident waiting for a reply" : "residents waiting for a reply",
      href: "/inbox",
    },
    toConfirm > 0 && {
      n: toConfirm,
      label: toConfirm === 1 ? "resident leaving, to confirm" : "residents leaving, to confirm",
      href: "/occupancy#leaving",
    },
    dueOut > 0 && {
      n: dueOut,
      label: dueOut === 1 ? "bed to vacate today" : "beds to vacate today",
      href: "/occupancy#leaving",
    },
    calls > 0 && {
      n: calls,
      label: calls === 1 ? "person to call about a bed" : "people to call about a bed",
      href: "/enquiries",
    },
    unmarked && { label: "Staff attendance not marked today", href: "/staff-attendance" },
  ].filter((line) => line !== false);

  return (
    <section aria-labelledby="attention-heading" className="space-y-3">
      <SectionHeading id="attention-heading">Needs you today</SectionHeading>
      {lines.length === 0 ? (
        <p className="panel px-4 py-3 text-sm text-slate-600">Nothing is waiting.</p>
      ) : (
        <ul className="panel divide-y divide-slate-100 overflow-hidden">
          {lines.map((line) => (
            <li key={line.label}>
              <Link
                href={line.href}
                className="flex min-h-12 items-center gap-3 px-4 py-2 font-medium text-slate-900 hover:bg-brand-50"
              >
                <span
                  className={cn(
                    "grid h-7 w-9 shrink-0 place-items-center rounded-md font-semibold tabular-nums",
                    "late" in line ? "bg-red-600 text-white" : "bg-amber-400 text-brand-900",
                  )}
                >
                  {"n" in line ? line.n : <span aria-hidden="true">!</span>}
                </span>{" "}
                {line.label}
              </Link>
              {"newest" in line && line.newest && (
                <ul className="pr-4 pb-2 pl-16 text-sm text-slate-600">
                  {line.newest.map((complaint) => (
                    <li key={complaint.id}>
                      <Link
                        href={`/complaints/${complaint.id}`}
                        className="flex justify-between gap-3 rounded py-1 hover:underline"
                      >
                        <span className="min-w-0 truncate">
                          {[complaint.title, complaint.where].filter(Boolean).join(", ")}
                        </span>
                        <span className="shrink-0 text-slate-500">
                          {timeAgo(complaint.createdAt, now)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Beds (E8-T1), from the same views as the occupancy screen, with a board of
 * every one of them. Marigold beds owe rent.
 */
export async function BedSection({ hostelId }: { hostelId: string }) {
  const supabase = await createClient();
  const [snapshot, owing] = await Promise.all([
    getOccupancySnapshot(supabase, hostelId),
    getOverdueResidentIds(supabase, hostelId),
  ]);
  const occupancy = snapshot.hostel;

  return (
    <section aria-labelledby="occupancy-kpis" className="space-y-3">
      <SectionHeading id="occupancy-kpis">Beds today</SectionHeading>
      {occupancy.totalBeds === 0 ? (
        <p className="panel p-4 text-sm text-slate-600">
          No beds yet.{" "}
          <Link href="/rooms/new" className="font-medium text-brand-700 underline">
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
            <BedBoard snapshot={snapshot} owing={owing} />
          </div>
        </>
      )}
    </section>
  );
}

/**
 * Money (E8-T1). Collected and billed follow the range; outstanding and
 * overdue are what is owed today, matching the fee list.
 */
export async function MoneySection({
  hostelId,
  range,
}: {
  hostelId: string;
  range: DashboardRange;
}) {
  const supabase = await createClient();
  const money = await getDashboardMoney(supabase, hostelId, range);
  const period = `${formatDay(range.from)} to ${formatDay(range.to)}`;

  return (
    <div>
      <Figures
        items={[
          {
            label: "Collected",
            value: formatPaise(money.collected),
            note: `${count(money.payments, "payment", "payments")}, ${period}`,
          },
          {
            label: "Billed",
            value: formatPaise(money.billed),
            note: `${count(money.invoices, "invoice", "invoices")} for months in range`,
          },
          {
            label: "Outstanding",
            value: formatPaise(money.outstanding),
            note: "owed today, all months",
            href: "/fees",
          },
          {
            label: "Overdue",
            value: formatPaise(money.overdue),
            note: count(money.overdueResidents, "resident", "residents"),
            href: "/fees?status=overdue",
            tone: money.overdue > 0 ? "late" : undefined,
          },
        ]}
      />
      {money.depositsHeld > 0 && (
        <p className="mt-2 text-sm text-slate-600">
          <span className="font-medium text-slate-900 tabular-nums">
            {formatPaise(money.depositsHeld)}
          </span>{" "}
          in security deposits is held for residents. It is not counted as collected.
        </p>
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
  const [activity, overdue, complaints] = await Promise.all([
    getRecentActivity(supabase, hostelId),
    getOverdueResidents(supabase, hostelId),
    getComplaintCounts(supabase, hostelId),
  ]);
  return (
    <div className="space-y-6">
      <ComplaintsPanel counts={complaints} />
      <div className="grid gap-6 lg:grid-cols-2">
        <ActivityPanel items={activity} now={new Date()} />
        <OverduePanel residents={overdue.residents} total={overdue.total} today={today} />
      </div>
    </div>
  );
}
