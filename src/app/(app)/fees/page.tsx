import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/shell/PageHeader";
import {
  Alert,
  buttonClass,
  EmptyState,
  focusRing,
  Pager,
  PhoneLink,
  Table,
  TBody,
  Td,
  Th,
  THead,
  Tr,
} from "@/components/ui";
import { DetailFilters } from "@/features/fees/components/DetailFilters";
import { PaymentDialog } from "@/features/fees/components/PaymentDialog";
import { PaymentStatus } from "@/features/fees/components/PaymentStatus";
import { PaymentsToConfirm } from "@/features/fees/components/PaymentsToConfirm";
import {
  FEE_PAGE_SIZE,
  getFeeList,
  getFeeSummary,
  getPendingCheques,
  getUnbilledResidents,
  type FeeStatusFilter,
} from "@/features/fees/queries";
import { floorLabel } from "@/features/rooms/options";
import { getClaims, getWaitingAmounts } from "@/features/upi/queries";
import { cn } from "@/lib/cn";
import { requireActiveHostel } from "@/lib/hostels/active";
import { formatMonth, formatPaise, shiftMonth } from "@/lib/money";
import { fetchAllPages } from "@/lib/pagination";
import { createClient } from "@/lib/supabase/server";
import { todayIst } from "@/lib/validation";

export const metadata: Metadata = { title: "Fees" };

type SearchParams = Record<string, string | string[] | undefined>;
type View = "pending" | "paid" | "details";

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const formatDay = (value: string) => day.format(new Date(value));
const invoices = (n: number) => `${n} ${n === 1 ? "invoice" : "invoices"}`;

/**
 * Money, in the order it needs attention (E7-T6): payments to check, then
 * what is pending and what is paid, then every invoice by floor and room.
 * A list appears only once it is asked for.
 */
export default async function FeesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { user, hostel } = await requireActiveHostel();
  const params = await searchParams;
  const view = (["pending", "paid", "details"] as const).find((v) => v === single(params.show));
  const pageParam = Number(single(params.page));
  const page = Number.isInteger(pageParam) && pageParam > 1 ? pageParam : 1;
  const supabase = await createClient();

  const month = shiftMonth(todayIst(), 0);
  const isOwner = user.role === "owner";

  const [claims, cheques, summary, unbilled, rooms] = await Promise.all([
    getClaims(supabase, hostel.id, { status: "waiting", page: 1 }),
    getPendingCheques(supabase, hostel.id),
    getFeeSummary(supabase, hostel.id),
    getUnbilledResidents(supabase, hostel.id, month),
    view === "details"
      ? fetchAllPages((first, last) =>
          supabase
            .from("room_inventory")
            .select("id, room_number, floor")
            .eq("hostel_id", hostel.id)
            .order("floor")
            .order("room_sort")
            .order("id")
            .range(first, last),
        )
      : [],
  ]);

  const floors = [...new Set(rooms.flatMap((room) => room.floor ?? []))];
  const floorParam = single(params.floor);
  const floor = floors.find((value) => String(value) === floorParam);
  const onFloor = rooms.filter((room) => floor === undefined || room.floor === floor);
  const room = onFloor.find((value) => value.id === single(params.room));
  const status =
    view === "details"
      ? (["pending", "paid"] as const).find((v) => v === single(params.status))
      : view;
  const roomIds = room
    ? [room.id!]
    : floor === undefined
      ? null
      : onFloor.flatMap((value) => value.id ?? []);

  const href = (target: number) => {
    const next = new URLSearchParams();
    for (const key of ["show", "floor", "room", "status"]) {
      const text = single(params[key]);
      if (text) next.set(key, text);
    }
    if (target > 1) next.set("page", String(target));
    return next.size ? `/fees?${next}` : "/fees";
  };

  const list = view
    ? await getFeeList(supabase, hostel.id, { status: status ?? null, roomIds, page })
    : undefined;
  if (list === null) redirect(href(1));
  const anyInvoices = summary.pending.invoices + summary.paid.invoices > 0;

  return (
    <>
      <PageHeader title="Fees" />

      <div className="space-y-8">
        <PaymentsToConfirm
          claims={claims?.rows ?? []}
          claimCount={claims?.total ?? 0}
          cheques={cheques}
          isOwner={isOwner}
        />

        {!anyInvoices ? (
          <>
            {unbilled > 0 && <NotBilled residents={unbilled} month={month} isOwner={isOwner} />}
            <EmptyState
              title="No invoices yet"
              description="Rent appears here once the month is billed in Settings, under Fees."
              action={
                isOwner &&
                unbilled === 0 && (
                  <Link
                    href="/settings/fees#bill"
                    className={buttonClass({ variant: "secondary" })}
                  >
                    Open fee settings
                  </Link>
                )
              }
            />
          </>
        ) : (
          <section aria-labelledby="summary-heading" className="space-y-3">
            <h2 id="summary-heading" className="text-lg font-semibold text-slate-900">
              Summary
            </h2>
            {unbilled > 0 && <NotBilled residents={unbilled} month={month} isOwner={isOwner} />}
            <div className="grid grid-cols-2 gap-3">
              <SummaryButton
                show="pending"
                label="Pending"
                view={view}
                amount={summary.pending.amount}
                note={`${invoices(summary.pending.invoices)}, all months`}
                tone="text-red-700"
              />
              <SummaryButton
                show="paid"
                label="Paid"
                view={view}
                amount={summary.paid.amount}
                note={`${invoices(summary.paid.invoices)}, all months`}
                tone="text-green-700"
              />
            </div>
            <Link
              href={view === "details" ? "/fees" : "/fees?show=details"}
              scroll={false}
              aria-current={view === "details" ? "true" : undefined}
              className={buttonClass({
                variant: view === "details" ? "primary" : "secondary",
                className: "w-full sm:w-auto",
              })}
            >
              Detailed info
            </Link>

            {view === "details" && (
              <DetailFilters
                floors={floors.map((value) => ({ value: String(value), label: floorLabel(value) }))}
                rooms={onFloor.map((value) => ({
                  value: value.id ?? "",
                  label: `Room ${value.room_number}`,
                }))}
              />
            )}
            {view === "pending" && summary.pending.invoices > 0 && (
              <div>
                <Link
                  href="/messages"
                  className={buttonClass({ variant: "secondary", className: "w-full sm:w-auto" })}
                >
                  Send fee reminders
                </Link>
              </div>
            )}
            {list && (
              <InvoiceList
                list={list}
                status={status ?? null}
                page={page}
                href={href}
                upiWaiting={await getWaitingAmounts(
                  supabase,
                  hostel.id,
                  list.rows.map((row) => row.residentId),
                )}
              />
            )}
          </section>
        )}
      </div>
    </>
  );
}

/** Rent is billed only when the owner does it, so a month left out has to be said. */
function NotBilled({
  residents,
  month,
  isOwner,
}: {
  residents: number;
  month: string;
  isOwner: boolean;
}) {
  return (
    <Alert
      tone="warning"
      title={`${residents} ${residents === 1 ? "resident has" : "residents have"} no bill for ${formatMonth(month)} yet`}
    >
      <p>Their rent for the month is not in the totals below.</p>
      {isOwner ? (
        <Link href="/settings/fees#bill" className={buttonClass({ className: "mt-3" })}>
          Bill the month
        </Link>
      ) : (
        <p className="mt-1">Only the hostel owner can bill the month. Please ask them.</p>
      )}
    </Alert>
  );
}

/** A total that opens its invoices, and closes them again. */
function SummaryButton({
  show,
  label,
  view,
  amount,
  note,
  tone,
}: {
  show: "pending" | "paid";
  label: string;
  view: View | undefined;
  amount: number;
  note: string;
  /** The amount's colour; nothing at all stays black. */
  tone: string;
}) {
  const open = view === show;
  return (
    <Link
      href={open ? "/fees" : `/fees?show=${show}`}
      scroll={false}
      aria-current={open ? "true" : undefined}
      className={cn(
        "panel p-4 hover:bg-brand-50",
        open && "outline-2 -outline-offset-2 outline-brand-600",
        focusRing,
      )}
    >
      <span className="block font-medium text-slate-700">{label}</span>{" "}
      <span
        className={cn(
          "block text-xl font-semibold break-words tabular-nums sm:text-2xl",
          amount > 0 ? tone : "text-slate-900",
        )}
      >
        {formatPaise(amount)}
      </span>{" "}
      <span className="block text-sm text-slate-600">{note}</span>
    </Link>
  );
}

/**
 * Invoices. A part-paid one is in both lists: under Pending with what is
 * left, under Paid with what was paid, so each list adds up to its total.
 */
function InvoiceList({
  list,
  status,
  page,
  href,
  upiWaiting,
}: {
  list: NonNullable<Awaited<ReturnType<typeof getFeeList>>>;
  status: FeeStatusFilter | null;
  page: number;
  href: (page: number) => string;
  upiWaiting: Map<string, number>;
}) {
  const { rows, total } = list;
  if (rows.length === 0) return <EmptyState title="No invoices here" />;
  const owed = status === "pending";
  return (
    <>
      <Table caption="Invoices">
        <THead>
          <tr>
            <Th>Resident</Th>
            <Th>Bed</Th>
            <Th>Month</Th>
            {status !== "paid" && <Th className="text-right">Pending</Th>}
            {!owed && <Th className="text-right">Paid</Th>}
            {owed && <Th>Due</Th>}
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
                  className="font-medium text-brand-700 hover:underline max-md:-mt-3 max-md:flex max-md:min-h-11 max-md:w-fit max-md:items-center"
                >
                  {row.residentName}
                </Link>
                {row.residentPhone && (
                  <PhoneLink
                    phone={row.residentPhone}
                    className="block w-fit py-1 text-sm text-slate-600 md:py-0 md:text-xs"
                  />
                )}
              </Td>
              <Td label="Bed">{row.bedLabel ?? row.roomNumber ?? "—"}</Td>
              <Td label="Month">{formatMonth(row.periodMonth, { short: true })}</Td>
              {status !== "paid" && (
                <Td label="Pending" className="text-right font-medium tabular-nums">
                  {formatPaise(row.balance)}
                  {row.pendingCheques > 0 && (
                    <span className="block text-xs font-normal text-slate-600">
                      {formatPaise(row.pendingCheques)} cheque not cleared
                    </span>
                  )}
                </Td>
              )}
              {!owed && (
                <Td label="Paid" className="text-right font-medium tabular-nums">
                  {formatPaise(row.paid)}
                </Td>
              )}
              {owed && <Td label="Due">{formatDay(row.dueDate)}</Td>}
              <Td phone="badge">
                <PaymentStatus invoice={row} />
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
      <Pager page={page} pageSize={FEE_PAGE_SIZE} total={total} href={href} />
    </>
  );
}
