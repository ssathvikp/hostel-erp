import Link from "next/link";

import {
  countOverdueComplaints,
  getComplaintCounts,
  getNewComplaints,
} from "@/features/complaints/queries";
import { getHostelOccupancy, occupancyPercent } from "@/features/occupancy/queries";
import { countWaitingQuestions } from "@/features/resident-home/queries";
import { getAttendanceSheet } from "@/features/staff-attendance/queries";
import { countWaitingClaims } from "@/features/upi/queries";
import { formatPaise } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";

import {
  getDashboardMoney,
  getOccupancyTrend,
  getOverdueResidents,
  getRecentActivity,
} from "../queries";
import type { DashboardRange } from "../range";
import { ActivityPanel, ComplaintsPanel, OverduePanel, Panel, timeAgo } from "./Panels";
import { TrendChart } from "./TrendChart";

const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const formatDay = (value: string) => day.format(new Date(`${value}T00:00:00Z`));

function Tile({
  label,
  value,
  note,
  href,
}: {
  label: string;
  value: string;
  note?: string;
  href?: string;
}) {
  const body = (
    <>
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className="mt-1 text-lg font-semibold sm:text-2xl text-slate-900">{value}</dd>
      {note && <dd className="mt-0.5 text-xs text-slate-500">{note}</dd>}
    </>
  );
  const box = "block h-full rounded-lg border border-slate-200 bg-white p-3 shadow-xs md:p-4";
  return (
    <div>
      {href ? (
        <Link href={href} className={`${box} hover:border-brand-300`}>
          <dl>{body}</dl>
        </Link>
      ) : (
        <dl className={box}>{body}</dl>
      )}
    </div>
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
  const [claims, complaints, late, questions, attendance] = await Promise.all([
    countWaitingClaims(supabase, hostelId),
    getNewComplaints(supabase, hostelId, NEWEST_SHOWN),
    countOverdueComplaints(supabase, hostelId),
    countWaitingQuestions(supabase, hostelId),
    getAttendanceSheet(supabase, hostelId, today),
  ]);
  const unmarked = attendance.length > 0 && attendance.every((row) => row.status === null);
  const now = new Date();
  const lines = [
    claims > 0 && {
      label: count(claims, "UPI payment to confirm", "UPI payments to confirm"),
      href: "/fees/upi",
    },
    complaints.total > 0 && {
      label: count(complaints.total, "new complaint", "new complaints"),
      href: "/complaints?status=new",
      newest: complaints.rows,
    },
    late > 0 && {
      label: count(late, "complaint past its target", "complaints past their target"),
      href: "/complaints?overdue=1",
      alert: true,
    },
    questions > 0 && {
      label: count(questions, "question from residents", "questions from residents"),
      href: "/questions",
    },
    unmarked && { label: "Staff attendance not marked today", href: "/staff-attendance" },
  ].filter((line) => line !== false);

  return (
    <section aria-labelledby="attention-heading">
      <h2 id="attention-heading" className="mb-2 text-sm font-medium text-slate-600">
        Needs you today
      </h2>
      {lines.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 shadow-xs">
          Nothing is waiting.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white shadow-xs">
          {lines.map((line) => (
            <li key={line.href}>
              <Link
                href={line.href}
                className={`flex min-h-11 items-center justify-between gap-3 px-4 py-2 text-sm font-medium hover:bg-slate-50 ${
                  "alert" in line ? "text-red-700" : "text-slate-900"
                }`}
              >
                {line.label}
                <span aria-hidden="true" className="text-slate-400">
                  →
                </span>
              </Link>
              {"newest" in line && line.newest && (
                <ul className="space-y-1 px-4 pb-3 text-xs text-slate-600">
                  {line.newest.map((complaint) => (
                    <li key={complaint.id}>
                      <Link
                        href={`/complaints/${complaint.id}`}
                        className="flex justify-between gap-3 rounded py-1 hover:underline"
                      >
                        <span className="min-w-0 truncate">
                          {[complaint.title, complaint.where].filter(Boolean).join(", ")}
                        </span>
                        <span className="shrink-0">{timeAgo(complaint.createdAt, now)}</span>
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

const TILE_ROW = "grid grid-cols-2 gap-3 lg:grid-cols-4";

/**
 * KPI cards (E8-T1). Occupancy is today's, from the same view as the
 * occupancy screen; collected and billed follow the range; outstanding and
 * overdue are what is owed today, matching the fee list.
 */
export async function KpiSection({ hostelId, range }: { hostelId: string; range: DashboardRange }) {
  const supabase = await createClient();
  const [occupancy, money] = await Promise.all([
    getHostelOccupancy(supabase, hostelId),
    getDashboardMoney(supabase, hostelId, range),
  ]);
  const period = `${formatDay(range.from)} – ${formatDay(range.to)}`;

  return (
    <div className="space-y-6">
      <section aria-labelledby="occupancy-kpis">
        <h2 id="occupancy-kpis" className="mb-2 text-sm font-medium text-slate-600">
          Beds today
        </h2>
        {occupancy.totalBeds === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600">
            No beds yet.{" "}
            <Link href="/rooms/new" className="font-medium text-brand-700 underline">
              Add your first room
            </Link>{" "}
            and occupancy will show here.
          </p>
        ) : (
          <div className={TILE_ROW}>
            <Tile label="Total beds" value={String(occupancy.totalBeds)} href="/occupancy" />
            <Tile label="Occupied" value={String(occupancy.occupiedBeds)} href="/occupancy" />
            <Tile
              label="Vacant"
              value={String(occupancy.vacantBeds)}
              note={
                occupancy.outOfServiceBeds > 0
                  ? `${occupancy.outOfServiceBeds} more out of service`
                  : undefined
              }
              href="/occupancy"
            />
            <Tile label="Occupancy" value={`${occupancyPercent(occupancy)}%`} href="/occupancy" />
          </div>
        )}
      </section>

      <section aria-labelledby="money-kpis">
        <h2 id="money-kpis" className="mb-2 text-sm font-medium text-slate-600">
          Money
        </h2>
        <div className={TILE_ROW}>
          <Tile
            label="Collected"
            value={formatPaise(money.collected)}
            note={`${money.payments} ${money.payments === 1 ? "payment" : "payments"}, ${period}`}
          />
          <Tile
            label="Billed"
            value={formatPaise(money.billed)}
            note={`${money.invoices} ${money.invoices === 1 ? "invoice" : "invoices"} for months in range`}
          />
          <Tile
            label="Outstanding"
            value={formatPaise(money.outstanding)}
            note="owed today, all months"
            href="/fees"
          />
          <Tile
            label="Overdue"
            value={formatPaise(money.overdue)}
            note={`${money.overdueResidents} ${money.overdueResidents === 1 ? "resident" : "residents"}`}
            href="/fees?status=overdue"
          />
        </div>
        {money.depositsHeld > 0 && (
          <p className="mt-2 text-sm text-slate-600">
            <span className="font-medium text-slate-900 tabular-nums">
              {formatPaise(money.depositsHeld)}
            </span>{" "}
            in security deposits is held for residents. It is not counted as collected.
          </p>
        )}
      </section>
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
