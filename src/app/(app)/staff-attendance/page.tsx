import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/shell/PageHeader";
import { Alert, buttonClass, DayPicker, EmptyState } from "@/components/ui";
import { AttendanceForm } from "@/features/staff-attendance/components/AttendanceForm";
import { ATTENDANCE_LABELS, ATTENDANCE_STATUSES } from "@/features/staff-attendance/options";
import { getAttendanceSheet } from "@/features/staff-attendance/queries";
import { addDays, dayParam } from "@/lib/days";
import { requireActiveHostel } from "@/lib/hostels/active";
import { createClient } from "@/lib/supabase/server";
import { todayIst } from "@/lib/validation";

export const metadata: Metadata = { title: "Staff attendance" };

/** Who came to work, day by day. Staff can mark today and yesterday. */
export default async function StaffAttendancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, hostel } = await requireActiveHostel();
  const today = todayIst();
  const day = dayParam((await searchParams).day, today);
  const isOwner = user.role === "owner";
  const rows = await getAttendanceSheet(await createClient(), hostel.id, day);
  const marked = rows.filter((row) => row.status !== null);
  const canMark = isOwner || day >= addDays(today, -1);
  const summary = ATTENDANCE_STATUSES.map((status) => ({
    status,
    count: marked.filter((row) => row.status === status).length,
  })).filter(({ count }) => count > 0);

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Staff attendance"
        description="Who came to work today."
        actions={
          isOwner && (
            <Link
              href={`/staff-attendance/month?month=${day.slice(0, 7)}`}
              className={buttonClass({ variant: "secondary" })}
            >
              See the month
            </Link>
          )
        }
      />
      <DayPicker path="/staff-attendance" day={day} max={today} />
      {rows.length === 0 ? (
        isOwner ? (
          <EmptyState
            title={day === today ? "Add your staff first" : "Nobody worked here that day"}
            description="Everyone you pay goes on the staff list, whether or not they sign in."
            action={
              <Link href="/settings/staff" className={buttonClass()}>
                Go to the staff list
              </Link>
            }
          />
        ) : (
          <EmptyState
            title="Nobody on the staff list"
            description="Ask the owner to add the staff list."
          />
        )
      ) : (
        <>
          <p className="text-sm text-slate-700">
            {marked.length === 0
              ? "Not marked yet."
              : [
                  ...summary.map(({ status, count }) => `${ATTENDANCE_LABELS[status]}: ${count}`),
                  ...(marked.length < rows.length
                    ? [`Not marked: ${rows.length - marked.length}`]
                    : []),
                ].join(" · ")}
          </p>
          {canMark ? (
            <AttendanceForm key={day} day={day} rows={rows} />
          ) : (
            <>
              <Alert tone="info">
                You can mark today and yesterday. Ask the owner to change an older day.
              </Alert>
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white px-4 text-sm">
                {rows.map((row) => (
                  <li key={row.id} className="flex justify-between gap-3 py-3">
                    <span className="font-medium text-slate-900">{row.name}</span>
                    <span className="text-slate-700">
                      {row.status ? ATTENDANCE_LABELS[row.status] : "Not marked"}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}
