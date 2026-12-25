import { NextResponse, type NextRequest } from "next/server";

import { branchCsv, getBranchReport } from "@/features/reports/branches";
import { isCalendarDate } from "@/lib/days";
import { getHostelContext } from "@/lib/hostels/active";
import { logUnexpected } from "@/lib/request-context";
import { createClient } from "@/lib/supabase/server";

function badRequest(message: string) {
  return new NextResponse(message, { status: 400, headers: { "Content-Type": "text/plain" } });
}

/** Exports of a range of dates, and the database function that writes each one. */
const RANGE_EXPORTS = {
  collections: "collections_csv",
  complaints: "complaints_csv",
  expenses: "expenses_csv",
} as const;

/** Exports of one month. */
const MONTH_EXPORTS = { register: "fee_register_csv", gst: "gst_register_csv" } as const;

/**
 * CSV exports (E13-T12, E15-T11, EP-12): `?kind=...` with `from` and `to`
 * for collections, complaints, expenses and branches, or `month=YYYY-MM` for
 * the fee register and GST summary. The database builds each file in one
 * call, so it is never cut at the API's row limit; `branches` has one row per
 * hostel the owner has, so the app writes it.
 */
export async function GET(request: NextRequest) {
  const { active } = await getHostelContext();
  if (!active) return new NextResponse("Not found", { status: 404 });

  const params = request.nextUrl.searchParams;
  const kind = params.get("kind") ?? "";
  const supabase = await createClient();
  let result: { data: unknown; error: { message: string } | null };
  let filename: string;

  if (Object.hasOwn(RANGE_EXPORTS, kind) || kind === "branches") {
    const from = params.get("from") ?? "";
    const to = params.get("to") ?? "";
    if (!isCalendarDate(from) || !isCalendarDate(to) || from > to) {
      return badRequest("Choose a start date on or before the end date.");
    }
    if (kind === "branches") {
      const { rows } = await getBranchReport(supabase, from, to);
      result = { data: branchCsv(rows), error: null };
    } else {
      result = await supabase.rpc(RANGE_EXPORTS[kind as keyof typeof RANGE_EXPORTS], {
        p_hostel_id: active.id,
        p_from: from,
        p_to: to,
      });
    }
    filename = `${kind === "branches" ? "all-hostels" : kind}-${from}-to-${to}.csv`;
  } else if (Object.hasOwn(MONTH_EXPORTS, kind)) {
    const month = params.get("month") ?? "";
    if (!isCalendarDate(`${month}-01`)) return badRequest("Choose a month.");
    result = await supabase.rpc(MONTH_EXPORTS[kind as keyof typeof MONTH_EXPORTS], {
      p_hostel_id: active.id,
      p_month: `${month}-01`,
    });
    filename = `${kind === "gst" ? "gst" : "fee"}-register-${month}.csv`;
  } else {
    return badRequest("Unknown export.");
  }

  if (result.error) {
    await logUnexpected("exportReport", result.error);
    return new NextResponse("The export could not be made. Try again.", { status: 500 });
  }
  // A byte-order mark so spreadsheet apps read ₹ and names in UTF-8.
  return new NextResponse(`\uFEFF${result.data as string}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
