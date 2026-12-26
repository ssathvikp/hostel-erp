import { NextResponse, type NextRequest } from "next/server";

import { attendanceCsv } from "@/features/staff-attendance/csv";
import { getAttendanceMonth } from "@/features/staff-attendance/queries";
import { getSessionUser } from "@/lib/auth/session";
import { isCalendarDate } from "@/lib/days";
import { getHostelContext } from "@/lib/hostels/active";
import { logUnexpected } from "@/lib/request-context";
import { createClient } from "@/lib/supabase/server";
import { todayIst } from "@/lib/validation";

/** One month of staff attendance as CSV: `?month=YYYY-MM`. Owner only. */
export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  const { active } = await getHostelContext();
  if (user?.role !== "owner" || !active) return new NextResponse("Not found", { status: 404 });
  const month = request.nextUrl.searchParams.get("month") ?? "";
  if (!isCalendarDate(`${month}-01`)) return new NextResponse("Choose a month.", { status: 400 });
  try {
    const people = await getAttendanceMonth(await createClient(), active.id, `${month}-01`);
    // A byte-order mark so spreadsheet apps read names in UTF-8.
    return new NextResponse(`\uFEFF${attendanceCsv(people, `${month}-01`, todayIst())}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="staff-attendance-${month}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    await logUnexpected("exportAttendance", error);
    return new NextResponse("The export could not be made. Try again.", { status: 500 });
  }
}
