import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import {
  Badge,
  buttonClass,
  EmptyState,
  PhoneCollapse,
  Table,
  TBody,
  Td,
  Th,
  THead,
  Tr,
  PhoneLink,
} from "@/components/ui";
import { ApplyLateFeesButton } from "@/features/fees/components/ChargeForms";
import { FeeFilters } from "@/features/fees/components/FeeFilters";
import { GenerateInvoicesForm } from "@/features/fees/components/GenerateInvoicesForm";
import { PaymentDialog } from "@/features/fees/components/PaymentDialog";
import {
  DUE_STATUS_LABELS,
  DUE_STATUS_ORDER,
  DUE_STATUS_TONES,
  isDueStatus,
} from "@/features/fees/options";
import {
  FEE_PAGE_SIZE,
  FEE_SORTS,
  getBilledMonths,
  getElectricityRate,
  getFeeList,
  getFeeTotals,
  getLateFeeRule,
  type FeeListFilters,
  type FeeSort,
} from "@/features/fees/queries";
import { countWaitingClaims, getWaitingAmounts } from "@/features/upi/queries";
import { cn } from "@/lib/cn";
import { isCalendarDate } from "@/lib/days";
import { requireActiveHostel } from "@/lib/hostels/active";
import { formatMonth, formatPaise } from "@/lib/money";
import { fetchAllPages } from "@/lib/pagination";
import { createClient } from "@/lib/supabase/server";
import { todayIst, uuid } from "@/lib/validation";

export const metadata: Metadata = { title: "Fees" };

type SearchParams = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseFilters(params: SearchParams): FeeListFilters {
  const status = single(params.status);
  const room = single(params.room);
  const month = single(params.month);
  const sort = single(params.sort);
  const page = Number(single(params.page));
  return {
    status: isDueStatus(status) ? status : null,
    roomId: room && uuid("Room").safeParse(room).success ? room : null,
    month: isCalendarDate(month) && month.endsWith("-01") ? month : null,
    sort: (FEE_SORTS as readonly string[]).includes(sort ?? "") ? (sort as FeeSort) : "outstanding",
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
}

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const formatDay = (value: string) => day.format(new Date(value));

/**
 * The rent register (E7-T6): every issued invoice with what was paid and
 * what is still due, running totals per status, and collection actions.
 */
export default async function FeesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { user, hostel } = await requireActiveHostel();
  const params = await searchParams;
  const filters = parseFilters(params);
  const supabase = await createClient();

  const [list, totals, months, rooms, lateFees, unitRate, upiCount] = await Promise.all([
    getFeeList(supabase, hostel.id, filters),
    getFeeTotals(supabase, hostel.id, filters),
    getBilledMonths(supabase, hostel.id),
    fetchAllPages((first, last) =>
      supabase
        .from("room_inventory")
        .select("id, room_number")
        .eq("hostel_id", hostel.id)
        .order("floor")
        .order("room_sort")
        .order("id")
        .range(first, last),
    ),
    getLateFeeRule(supabase, hostel.id),
    getElectricityRate(supabase, hostel.id),
    countWaitingClaims(supabase, hostel.id),
  ]);

  const href = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      const text = single(value);
      if (text) next.set(key, text);
    }
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return next.size ? `/fees?${next}` : "/fees";
  };

  if (!list) redirect(href({ page: null }));
  const { rows, total } = list;
  const upiWaiting = await getWaitingAmounts(
    supabase,
    hostel.id,
    rows.map((row) => row.residentId),
  );

  const isOwner = user.role === "owner";
  const lastPage = Math.max(1, Math.ceil(total / FEE_PAGE_SIZE));
  const anyInvoices = months.length > 0;
  const filtered = Boolean(filters.status || filters.roomId || filters.month);

  return (
    <>
      <PageHeader
        title="Fees"
        description="Invoices, payments and what is still due."
        actions={
          <>
            <Link
              href="/fees/upi"
              className={buttonClass({ variant: upiCount > 0 ? "primary" : "secondary" })}
            >
              {upiCount > 0 ? `UPI to confirm (${upiCount})` : "UPI"}
            </Link>
            <Link href="/fees/cheques" className={buttonClass({ variant: "secondary" })}>
              Cheques
            </Link>
            <Link href="/fees/electricity" className={buttonClass({ variant: "secondary" })}>
              Electricity
            </Link>
            <Link href="/fees/online" className={buttonClass({ variant: "secondary" })}>
              Online
            </Link>
            <Link href="/settings/fees" className={buttonClass({ variant: "secondary" })}>
              Rates
            </Link>
          </>
        }
      />

      {isOwner && (
        <PhoneCollapse title="Bill the month" defaultOpen={!anyInvoices}>
          <section
            aria-labelledby="generate-heading"
            className="mb-6 rounded-lg border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
          >
            <h2 id="generate-heading" className="mb-4 text-base font-semibold text-slate-900">
              Generate monthly invoices
            </h2>
            <GenerateInvoicesForm
              currentMonth={todayIst().slice(0, 7)}
              meteredElectricity={unitRate !== null}
            />
            {lateFees?.active && (
              <div className="mt-5 border-t border-slate-200 pt-5">
                <p className="mb-3 text-sm text-slate-600">
                  Late fees are applied every night. Apply them now to see today&apos;s on the
                  residents who owe them.
                </p>
                <ApplyLateFeesButton />
              </div>
            )}
          </section>
        </PhoneCollapse>
      )}

      {!anyInvoices ? (
        <EmptyState
          title="No invoices yet"
          description={
            isOwner
              ? "Set rates in Settings → Fees, allocate beds, then generate invoices for the month."
              : "The hostel owner generates invoices each month. They will appear here."
          }
        />
      ) : (
        <>
          <section
            aria-label="Totals by status"
            className="mb-4 grid grid-cols-2 gap-3 md:mb-6 lg:grid-cols-4"
          >
            {DUE_STATUS_ORDER.map((status) => {
              const bucket = totals[status];
              const active = filters.status === status;
              return (
                <Link
                  key={status}
                  href={href({ status: active ? null : status, page: null })}
                  aria-current={active ? "true" : undefined}
                  className={cn(
                    "rounded-lg border bg-white p-3 shadow-xs hover:border-brand-300 md:p-4",
                    active ? "border-brand-600 ring-1 ring-brand-600" : "border-slate-200",
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <Badge tone={DUE_STATUS_TONES[status]}>{DUE_STATUS_LABELS[status]}</Badge>
                    <span className="text-xs text-slate-500">
                      {bucket.invoices} {bucket.invoices === 1 ? "invoice" : "invoices"}
                    </span>
                  </div>
                  <p className="mt-2 text-lg font-semibold text-slate-900 md:mt-3 md:text-xl">
                    {formatPaise(status === "paid" ? bucket.paid : bucket.balance)}
                  </p>
                  <p className="text-xs text-slate-500">
                    {status === "paid" ? "collected" : `still due of ${formatPaise(bucket.amount)}`}
                  </p>
                </Link>
              );
            })}
          </section>

          <PhoneCollapse title="Filters" defaultOpen={filtered}>
            <FeeFilters
              rooms={rooms.map((room) => ({
                value: room.id ?? "",
                label: `Room ${room.room_number}`,
              }))}
              months={months.map((month) => ({ value: month, label: formatMonth(month) }))}
            />
          </PhoneCollapse>

          {rows.length === 0 ? (
            <EmptyState
              title="No invoices match"
              description={filtered ? "Try a different status, month or room." : undefined}
              action={
                filtered ? (
                  <Link href="/fees" className={buttonClass({ variant: "secondary" })}>
                    Clear filters
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <>
              <Table caption="Invoices">
                <THead>
                  <tr>
                    <Th>Resident</Th>
                    <Th>Bed</Th>
                    <Th>Month</Th>
                    <Th className="text-right">Amount</Th>
                    <Th className="text-right">Paid</Th>
                    <Th className="text-right">Balance</Th>
                    <Th>Due</Th>
                    <Th>Status</Th>
                    <Th>
                      <span className="sr-only">Actions</span>
                    </Th>
                  </tr>
                </THead>
                <TBody>
                  {rows.map((row) => (
                    <Tr key={row.id}>
                      <Td phone="title">
                        <Link
                          href={`/residents/${row.residentId}`}
                          className="font-medium text-brand-700 hover:underline"
                        >
                          {row.residentName}
                        </Link>
                        {row.residentPhone && (
                          <PhoneLink
                            phone={row.residentPhone}
                            className="block w-fit py-1 text-sm text-slate-600 md:py-0 md:text-xs"
                          />
                        )}
                        {row.residentEmail && (
                          <a
                            href={`mailto:${row.residentEmail}`}
                            className="block text-xs text-slate-500 hover:underline max-md:hidden"
                          >
                            {row.residentEmail}
                          </a>
                        )}
                      </Td>
                      <Td label="Bed">{row.bedLabel ?? row.roomNumber ?? "—"}</Td>
                      <Td label="Month">{formatMonth(row.periodMonth, { short: true })}</Td>
                      <Td label="Amount" phone="hide" className="text-right tabular-nums">
                        {formatPaise(row.amount)}
                      </Td>
                      <Td label="Paid" phone="hide" className="text-right tabular-nums">
                        {formatPaise(row.paid)}
                      </Td>
                      <Td label="Balance" className="text-right font-medium tabular-nums">
                        {formatPaise(row.balance)}
                        {row.amount !== row.balance && (
                          <span className="font-normal text-slate-500 md:hidden">
                            {" "}
                            of {formatPaise(row.amount)}
                          </span>
                        )}
                      </Td>
                      <Td label="Due">{formatDay(row.dueDate)}</Td>
                      <Td phone="badge">
                        {row.dueStatus && (
                          <Badge tone={DUE_STATUS_TONES[row.dueStatus]}>
                            {DUE_STATUS_LABELS[row.dueStatus]}
                          </Badge>
                        )}
                      </Td>
                      <Td phone="actions">
                        <div className="flex justify-end gap-2">
                          {row.balance - row.pendingCheques > 0 && (
                            <PaymentDialog
                              residentName={row.residentName}
                              invoices={[
                                {
                                  id: row.id,
                                  label: formatMonth(row.periodMonth),
                                  balance: row.balance - row.pendingCheques,
                                },
                              ]}
                              upiWaiting={upiWaiting.get(row.residentId)}
                              triggerLabel="Record"
                              size="sm"
                            />
                          )}
                          <Link
                            href={`/fees/${row.id}`}
                            className={buttonClass({ variant: "secondary", size: "sm" })}
                            aria-label={`View invoice for ${row.residentName}, ${formatMonth(row.periodMonth)}`}
                          >
                            View
                          </Link>
                        </div>
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>

              <nav
                aria-label="Pagination"
                className="mt-4 flex items-center justify-between text-sm text-slate-600"
              >
                <span>
                  {total} {total === 1 ? "invoice" : "invoices"}
                </span>
                <div className="flex items-center gap-3">
                  {filters.page > 1 && (
                    <Link
                      href={href({ page: filters.page > 2 ? String(filters.page - 1) : null })}
                      className={buttonClass({ variant: "secondary", size: "sm" })}
                    >
                      Previous
                    </Link>
                  )}
                  <span>
                    Page {filters.page} of {lastPage}
                  </span>
                  {filters.page < lastPage && (
                    <Link
                      href={href({ page: String(filters.page + 1) })}
                      className={buttonClass({ variant: "secondary", size: "sm" })}
                    >
                      Next
                    </Link>
                  )}
                </div>
              </nav>
            </>
          )}
        </>
      )}
    </>
  );
}
