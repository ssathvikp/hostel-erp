import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import {
  Alert,
  Badge,
  buttonClass,
  EmptyState,
  pageNumber,
  Pager,
  Table,
  TBody,
  Td,
  Th,
  THead,
  Tile,
  Tr,
} from "@/components/ui";
import { RangeFilter } from "@/features/dashboard/components/RangeFilter";
import { getDashboardMoney } from "@/features/dashboard/queries";
import { parseRange, rangeQuery } from "@/features/dashboard/range";
import { ExpenseDialog, VoidExpenseDialog } from "@/features/expenses/components/ExpenseForms";
import { EXPENSE_CATEGORY_LABELS } from "@/features/expenses/options";
import { EXPENSE_PAGE_SIZE, getExpenses, getSpending } from "@/features/expenses/queries";
import { PAYMENT_MODE_LABELS } from "@/features/fees/options";
import { getAttendanceMonth } from "@/features/staff-attendance/queries";
import { countDays, countsLine, unmarkedLine } from "@/features/staff-attendance/summary";
import { getStaff } from "@/features/staff/queries";
import { requireActiveHostel } from "@/lib/hostels/active";
import { formatMonth, formatPaise, shiftMonth } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { todayIst } from "@/lib/validation";

export const metadata: Metadata = { title: "Expenses" };

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });

/** What the hostel spends (EP-12), and for the owner, what is left of what came in. */
export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { user, hostel } = await requireActiveHostel();
  const params = await searchParams;
  const today = todayIst();
  const range = parseRange(params, today);
  const page = pageNumber(params.page);
  const isOwner = user.role === "owner";
  const supabase = await createClient();
  // Pay for a month is often paid early in the next one, so show both.
  const months = [shiftMonth(today, 0), shiftMonth(today, -1)];
  const [spending, expenses, money, staff, attendance] = await Promise.all([
    getSpending(supabase, hostel.id, range.from, range.to),
    getExpenses(supabase, hostel.id, { from: range.from, to: range.to, page }),
    isOwner ? getDashboardMoney(supabase, hostel.id, range) : null,
    isOwner ? getStaff(supabase, hostel.id) : null,
    isOwner
      ? Promise.all(months.map((month) => getAttendanceMonth(supabase, hostel.id, month)))
      : null,
  ]);
  const attendanceLines = (id: string) =>
    (attendance ?? []).flatMap((people, i) => {
      const person = people.find((row) => row.id === id);
      // Say nothing for a hostel that does not keep attendance.
      if (!person || Object.keys(person.marks).length === 0) return [];
      const counts = countDays(person, months[i], today);
      const line = [countsLine(counts), unmarkedLine(counts)].filter(Boolean).join(" · ");
      return [`${formatMonth(months[i])}: ${line}`];
    });
  const query = rangeQuery(range);
  if (!expenses) redirect(`/expenses${query}`);
  const exportQuery = new URLSearchParams({ kind: "expenses", from: range.from, to: range.to });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses"
        description="What the hostel spends."
        actions={
          <>
            <Link
              href={`/reports/export?${exportQuery}`}
              className={buttonClass({ variant: "secondary" })}
              prefetch={false}
            >
              Download (CSV)
            </Link>
            <ExpenseDialog
              today={today}
              isOwner={isOwner}
              staff={(staff?.records ?? []).map(({ id, fullName }) => ({
                id,
                name: fullName,
                attendance: attendanceLines(id),
              }))}
            />
          </>
        }
      />
      <RangeFilter key={`${range.from}:${range.to}`} range={range} today={today} />
      {range.error && <Alert tone="error">{range.error} Showing this month instead.</Alert>}

      <div className="figures grid grid-cols-2 md:grid-cols-3">
        <Tile
          label="Spent"
          value={formatPaise(spending.total)}
          note={isOwner ? undefined : "Salaries are not included"}
        />
        {money && (
          <>
            <Tile
              label="Collected"
              value={formatPaise(money.collected)}
              note="As on the dashboard"
            />
            <Tile
              label="Left over"
              value={formatPaise(money.collected - spending.total)}
              note="Collected minus spent"
            />
          </>
        )}
      </div>

      {spending.rows.length > 0 && (
        <Table stack={false} caption="Spending by category">
          <THead>
            <tr>
              <Th>Category</Th>
              <Th className="text-right">Entries</Th>
              <Th className="text-right">Amount</Th>
            </tr>
          </THead>
          <TBody>
            {spending.rows.map((row) => (
              <Tr key={row.category}>
                <Td>{EXPENSE_CATEGORY_LABELS[row.category]}</Td>
                <Td className="text-right tabular-nums">{row.entries}</Td>
                <Td className="text-right tabular-nums">{formatPaise(row.amount)}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}

      {expenses.rows.length === 0 ? (
        <EmptyState title="No expenses recorded in this range" />
      ) : (
        <Table caption="Expenses">
          <THead>
            <tr>
              <Th>Date</Th>
              <Th>For</Th>
              <Th>Paid to</Th>
              <Th>Paid by</Th>
              <Th className="text-right">Amount</Th>
              <Th>Recorded by</Th>
              {isOwner && (
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              )}
            </tr>
          </THead>
          <TBody>
            {expenses.rows.map((row) => (
              <Tr key={row.id}>
                <Td label="Date">{day.format(new Date(row.spentOn))}</Td>
                <Td phone="title" className="whitespace-normal">
                  {EXPENSE_CATEGORY_LABELS[row.category]}
                  {row.note && <span className="block text-xs text-slate-500">{row.note}</span>}
                </Td>
                <Td label="Paid to" className="whitespace-normal">
                  {row.paidTo ?? "—"}
                </Td>
                <Td label="Paid by">
                  {PAYMENT_MODE_LABELS[row.mode]}
                  {row.reference && (
                    <span className="block text-xs text-slate-500">{row.reference}</span>
                  )}
                </Td>
                <Td label="Amount" className="text-right tabular-nums">
                  {formatPaise(row.amount)}
                  {row.voidReason && (
                    <span className="block">
                      <Badge>Void: {row.voidReason}</Badge>
                    </span>
                  )}
                </Td>
                <Td label="Recorded by">{row.recordedBy ?? "—"}</Td>
                {isOwner && (
                  <Td phone="actions" className="text-right">
                    {!row.voidReason && (
                      <VoidExpenseDialog
                        id={row.id}
                        label={`${formatPaise(row.amount)} for ${EXPENSE_CATEGORY_LABELS[row.category].toLowerCase()}`}
                      />
                    )}
                  </Td>
                )}
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
      <Pager
        page={page}
        pageSize={EXPENSE_PAGE_SIZE}
        total={expenses.total}
        href={(to) => `/expenses${query ? `${query}&` : "?"}page=${to}`}
      />
    </div>
  );
}
