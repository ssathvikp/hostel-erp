import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import { Alert, buttonClass, Table, TBody, Td, Th, THead, Tr } from "@/components/ui";
import { RangeFilter } from "@/features/dashboard/components/RangeFilter";
import { parseRange } from "@/features/dashboard/range";
import { getBranchReport } from "@/features/reports/branches";
import { cn } from "@/lib/cn";
import { requireActiveHostel } from "@/lib/hostels/active";
import { formatPaise } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { todayIst } from "@/lib/validation";

export const metadata: Metadata = { title: "All hostels" };

/** Every hostel an owner runs, side by side. Owner only. */
export default async function BranchesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user } = await requireActiveHostel();
  if (user.role !== "owner") notFound();
  const today = todayIst();
  const range = parseRange(await searchParams, today);
  const { rows, total } = await getBranchReport(await createClient(), range.from, range.to);
  const exportQuery = new URLSearchParams({ kind: "branches", from: range.from, to: range.to });

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/reports", label: "Collection reports" }}
        title="All hostels"
        description="Beds and complaints are as of now. Money is for the dates you choose."
        actions={
          <Link
            href={`/reports/export?${exportQuery}`}
            className={buttonClass({ variant: "secondary" })}
            prefetch={false}
          >
            Download (CSV)
          </Link>
        }
      />
      <RangeFilter key={`${range.from}:${range.to}`} range={range} today={today} />
      {range.error && <Alert tone="error">{range.error} Showing this month instead.</Alert>}
      <Table caption="All hostels">
        <THead>
          <tr>
            <Th>Hostel</Th>
            <Th className="text-right">Beds filled</Th>
            <Th className="text-right">Billed</Th>
            <Th className="text-right">Collected</Th>
            <Th className="text-right">Still due</Th>
            <Th className="text-right">Spent</Th>
            <Th className="text-right">Left over</Th>
            <Th className="text-right">Open complaints</Th>
          </tr>
        </THead>
        <TBody>
          {[...rows, ...(rows.length > 1 ? [total] : [])].map((row) => (
            <Tr key={row.hostel_id} className={row === total ? "font-semibold" : undefined}>
              <Td phone="title" className="font-medium">
                {row.hostel_name}
              </Td>
              <Td label="Beds filled" className="text-right tabular-nums">
                {row.occupied_beds} of {row.total_beds}
              </Td>
              <Td label="Billed" className="text-right tabular-nums">
                {formatPaise(row.billed)}
              </Td>
              <Td label="Collected" className="text-right tabular-nums">
                {formatPaise(row.collected)}
              </Td>
              <Td
                label="Still due"
                className={cn("text-right tabular-nums", row.outstanding > 0 && "text-red-700")}
              >
                {formatPaise(row.outstanding)}
              </Td>
              <Td label="Spent" className="text-right tabular-nums">
                {formatPaise(row.spent)}
              </Td>
              <Td label="Left over" className="text-right tabular-nums">
                {formatPaise(row.collected - row.spent)}
              </Td>
              <Td label="Open complaints" className="text-right tabular-nums">
                {row.open_complaints}
                {row.overdue_complaints > 0 && ` (${row.overdue_complaints} late)`}
              </Td>
            </Tr>
          ))}
        </TBody>
      </Table>
    </div>
  );
}
