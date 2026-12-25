import type { Metadata } from "next";

import { PageHeader } from "@/components/shell/PageHeader";
import { Alert, DayPicker, EmptyState } from "@/components/ui";
import { RollCallForm } from "@/features/mess/components/MessForms";
import { NIGHT_STATUS_LABELS, NIGHT_STATUSES } from "@/features/mess/options";
import { getNightSheet } from "@/features/mess/queries";
import { dayParam } from "@/lib/days";
import { requireActiveHostel } from "@/lib/hostels/active";
import { createClient } from "@/lib/supabase/server";
import { todayIst } from "@/lib/validation";

export const metadata: Metadata = { title: "Night roll call" };

/** Who slept in the hostel, night by night (EP-12). */
export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { hostel } = await requireActiveHostel();
  const today = todayIst();
  const night = dayParam((await searchParams).day, today);
  const rows = await getNightSheet(await createClient(), hostel.id, night);
  const marked = rows.filter((row) => row.status !== null);

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Night roll call" description="Who is in tonight, and who is not." />
      <DayPicker path="/attendance" day={night} max={today} />
      {rows.length === 0 ? (
        <EmptyState title="Nobody had a bed that night" />
      ) : (
        <>
          {marked.length === 0 ? (
            <Alert tone="info">
              Not taken yet. Everyone starts as present: change who is not, then save.
            </Alert>
          ) : (
            <p className="text-sm text-slate-700">
              {NIGHT_STATUSES.map(
                (status) =>
                  `${NIGHT_STATUS_LABELS[status]}: ${marked.filter((row) => row.status === status).length}`,
              ).join(" · ")}
              {marked.length < rows.length && ` · Not marked: ${rows.length - marked.length}`}
            </p>
          )}
          <RollCallForm key={night} night={night} rows={rows} />
        </>
      )}
    </div>
  );
}
