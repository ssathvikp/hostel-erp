import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import { Badge, buttonClass, EmptyState } from "@/components/ui";
import {
  ATTENDANCE_LABELS,
  ATTENDANCE_LETTERS,
  ATTENDANCE_STATUSES,
  ATTENDANCE_TONES,
} from "@/features/staff-attendance/options";
import { getAttendanceMonth } from "@/features/staff-attendance/queries";
import {
  countDays,
  countsLine,
  dayState,
  monthDays,
  unmarkedLine,
  type DayState,
} from "@/features/staff-attendance/summary";
import { STAFF_JOB_LABELS, type StaffJob } from "@/features/staff/options";
import { cn } from "@/lib/cn";
import { dayLabel, isCalendarDate } from "@/lib/days";
import { requireActiveHostel } from "@/lib/hostels/active";
import { formatMonth, shiftMonth } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { todayIst } from "@/lib/validation";

export const metadata: Metadata = { title: "Staff attendance, month" };

const CELL: Record<DayState, string> = {
  present: "bg-emerald-50 text-emerald-800",
  half_day: "bg-amber-50 text-amber-900",
  absent: "bg-red-50 font-semibold text-red-800",
  leave: "bg-brand-50 text-slate-800",
  week_off: "bg-slate-100 text-slate-700",
  unmarked: "text-amber-800",
  outside: "bg-slate-50",
};

const letter = (state: DayState) =>
  state === "outside" ? "" : state === "unmarked" ? "–" : ATTENDANCE_LETTERS[state];
const words = (state: DayState) =>
  state === "outside"
    ? "does not count"
    : state === "unmarked"
      ? "not marked"
      : ATTENDANCE_LABELS[state].toLowerCase();

/** One month of attendance for everyone who worked in it. Owner only. */
export default async function AttendanceMonthPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, hostel } = await requireActiveHostel();
  if (user.role !== "owner") notFound();
  const today = todayIst();
  const thisMonth = `${today.slice(0, 7)}-01`;
  const requested = `${(await searchParams).month}-01`;
  const month = isCalendarDate(requested) && requested <= thisMonth ? requested : thisMonth;
  const people = await getAttendanceMonth(await createClient(), hostel.id, month);
  const days = monthDays(month);
  const href = (to: string) => `/staff-attendance/month?month=${to.slice(0, 7)}`;
  const link = buttonClass({ variant: "secondary" });

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/staff-attendance"
          className="inline-flex min-h-11 items-center text-sm font-medium text-brand-700 hover:underline md:min-h-0"
        >
          ← Mark a day
        </Link>
        <div className="mt-2">
          <PageHeader
            title={`Staff attendance, ${formatMonth(month)}`}
            actions={
              people.length > 0 && (
                <Link
                  href={`/staff-attendance/export?month=${month.slice(0, 7)}`}
                  prefetch={false}
                  className={link}
                >
                  Download (CSV)
                </Link>
              )
            }
          />
        </div>
      </div>
      <nav aria-label="Months" className="flex gap-3">
        <Link href={href(shiftMonth(month, -1))} className={link}>
          Month before
        </Link>
        {month < thisMonth && (
          <Link href={href(shiftMonth(month, 1))} className={link}>
            Month after
          </Link>
        )}
      </nav>

      {people.length === 0 ? (
        <EmptyState
          title="Nobody worked here that month"
          description="People on your staff list appear here for the months they were employed."
        />
      ) : (
        <>
          <ul className="space-y-3 lg:hidden">
            {people.map((person) => {
              const counts = countDays(person, month, today);
              return (
                <li
                  key={person.id}
                  className="space-y-1 rounded-lg border border-slate-200 bg-white p-4 text-sm shadow-xs"
                >
                  <h2 className="font-semibold text-slate-900">{person.name}</h2>
                  <p className="text-slate-600">{STAFF_JOB_LABELS[person.job as StaffJob]}</p>
                  <p className="text-slate-900">{countsLine(counts)}</p>
                  {counts.unmarked > 0 && (
                    <p className="font-medium text-amber-800">{unmarkedLine(counts)}</p>
                  )}
                  <details>
                    <summary className="flex min-h-11 cursor-pointer items-center font-medium text-brand-700">
                      See the days
                    </summary>
                    <ul className="divide-y divide-slate-100">
                      {days.map((day) => {
                        const state = dayState(person, day, today);
                        if (state === "outside") return null;
                        const note = person.marks[day]?.note;
                        return (
                          <li key={day} className="flex justify-between gap-3 py-2">
                            <span className="min-w-0">
                              {dayLabel(day)}
                              {note && (
                                <span className="block text-xs break-words text-slate-600">
                                  {note}
                                </span>
                              )}
                            </span>
                            <Badge
                              tone={state === "unmarked" ? "warning" : ATTENDANCE_TONES[state]}
                            >
                              {state === "unmarked" ? "Not marked" : ATTENDANCE_LABELS[state]}
                            </Badge>
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                </li>
              );
            })}
          </ul>

          <div className="hidden lg:block">
            <div
              role="region"
              aria-label="Attendance by day"
              tabIndex={0}
              className="overflow-x-auto rounded-lg border border-slate-200 bg-white"
            >
              <table className="w-full border-collapse text-center text-xs">
                <caption className="sr-only">Staff attendance, {formatMonth(month)}</caption>
                <thead className="bg-slate-50 text-slate-700">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-left font-medium">
                      Name
                    </th>
                    {days.map((day) => (
                      <th key={day} scope="col" className="min-w-6 py-2 font-medium">
                        <span aria-hidden="true">{Number(day.slice(8))}</span>
                        <span className="sr-only">{dayLabel(day)}</span>
                      </th>
                    ))}
                    {ATTENDANCE_STATUSES.map((status) => (
                      <th key={status} scope="col" className="px-2 py-2 font-medium">
                        {ATTENDANCE_LABELS[status]}
                      </th>
                    ))}
                    <th scope="col" className="px-2 py-2 font-medium">
                      Not marked
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {people.map((person) => {
                    const counts = countDays(person, month, today);
                    return (
                      <tr key={person.id}>
                        <th scope="row" className="px-3 py-2 text-left font-medium text-slate-900">
                          {person.name}
                          <span className="block font-normal text-slate-600">
                            {STAFF_JOB_LABELS[person.job as StaffJob]}
                          </span>
                        </th>
                        {days.map((day) => {
                          const state = dayState(person, day, today);
                          return (
                            <td
                              key={day}
                              className={cn("border-l border-slate-100", CELL[state])}
                              title={person.marks[day]?.note ?? undefined}
                            >
                              <span aria-hidden="true">{letter(state)}</span>
                              <span className="sr-only">{words(state)}</span>
                            </td>
                          );
                        })}
                        {ATTENDANCE_STATUSES.map((status) => (
                          <td
                            key={status}
                            className="border-l border-slate-100 text-slate-900 tabular-nums"
                          >
                            {counts[status]}
                          </td>
                        ))}
                        <td
                          className={cn(
                            "border-l border-slate-100 tabular-nums",
                            counts.unmarked > 0 ? "font-semibold text-amber-800" : "text-slate-900",
                          )}
                        >
                          {counts.unmarked}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              {ATTENDANCE_STATUSES.map(
                (status) =>
                  `${ATTENDANCE_LETTERS[status]}: ${ATTENDANCE_LABELS[status].toLowerCase()}`,
              ).join(" · ")}{" "}
              · –: not marked
            </p>
          </div>
          <p className="text-sm text-slate-700">
            This counts days. It does not change anyone&apos;s pay.
          </p>
        </>
      )}
    </div>
  );
}
