import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { PageHeader } from "@/components/shell/PageHeader";
import {
  Alert,
  Badge,
  buttonClass,
  Table,
  TBody,
  Td,
  Th,
  THead,
  Tr,
  PhoneLink,
} from "@/components/ui";
import { AllocateDialog } from "@/features/allocations/components/AllocateDialog";
import { StayActions } from "@/features/allocations/components/StayActions";
import { VACATE_REASON_LABELS } from "@/features/allocations/options";
import { getVacantBeds } from "@/features/allocations/queries";
import { EraseResidentDialog } from "@/features/data-protection/components/DataForms";
import { getMentions } from "@/features/data-protection/queries";
import { PaymentDialog } from "@/features/fees/components/PaymentDialog";
import { BalanceSentence, ResidentFees } from "@/features/fees/components/ResidentFees";
import {
  RESIDENT_FEE_STATUS_LABELS,
  RESIDENT_FEE_STATUS_TONES,
  residentFeeStatus,
} from "@/features/fees/options";
import {
  getResidentBalance,
  getResidentInvoices,
  getResidentMoney,
  getUnbilledResidentIds,
} from "@/features/fees/queries";
import { ResidentAccountPanel } from "@/features/resident-accounts/components/ResidentAccountPanel";
import { ResidentLinkPanel } from "@/features/resident-home/components/HomeForms";
import { getResidentLinkToken } from "@/features/resident-home/queries";
import { ResidentLeft } from "@/features/residents/components/ResidentLeft";
import { GENDER_LABELS, NOT_STAYING_LABELS } from "@/features/residents/options";
import { getWaitingAmounts } from "@/features/upi/queries";
import { requireActiveHostel } from "@/lib/hostels/active";
import { formatMonth, formatPaise } from "@/lib/money";
import { siteUrl } from "@/lib/payments/config";
import { qrSvg } from "@/lib/qr";
import { createClient } from "@/lib/supabase/server";
import { todayIst, uuid } from "@/lib/validation";
import type { Gender, ResidentStatus, VacateReason } from "@/types";

export const metadata: Metadata = { title: "Resident" };

// Calendar dates are stored as YYYY-MM-DD; format them without shifting days.
const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const moment = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

function formatDay(value: string | null) {
  return value ? day.format(new Date(value)) : "—";
}

function Card({ title, children, id }: { title: string; children: ReactNode; id: string }) {
  return (
    <section aria-labelledby={id} className="panel p-5 sm:p-6">
      <h2 id={id} className="mb-4 text-base font-semibold text-slate-900">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Details({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] gap-x-4 gap-y-3 text-sm sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)] sm:gap-x-6">
      {items.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-slate-500">{label}</dt>
          <dd className="break-words text-slate-900">{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The single view of a resident (E5-T5). */
export default async function ResidentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ registered?: string; updated?: string; erased?: string }>;
}) {
  const { user, hostel } = await requireActiveHostel();
  const { id } = await params;
  const { registered, updated, erased } = await searchParams;
  if (!uuid("Resident").safeParse(id).success) notFound();

  const supabase = await createClient();
  const [
    { data: resident, error },
    { data: allocations, error: allocationsError },
    vacantBeds,
    balance,
    invoices,
    linkToken,
    upiWaiting,
    unbilled,
  ] = await Promise.all([
    supabase.from("residents").select("*").eq("id", id).eq("hostel_id", hostel.id).maybeSingle(),
    supabase
      .from("allocations")
      .select(
        "id, start_date, end_date, vacate_reason, rooms(room_number), beds!allocations_bed_fkey(bed_label)",
      )
      .eq("resident_id", id)
      .eq("hostel_id", hostel.id)
      .order("start_date", { ascending: false }),
    getVacantBeds(supabase, hostel.id),
    getResidentBalance(supabase, hostel.id, id),
    getResidentInvoices(supabase, hostel.id, id),
    getResidentLinkToken(supabase, hostel.id, id),
    getWaitingAmounts(supabase, hostel.id, [id]),
    getUnbilledResidentIds(supabase, hostel.id, [id]),
  ]);
  if (error) throw error;
  if (allocationsError) throw allocationsError;
  if (!resident) notFound();

  const homeUrl = linkToken ? `${siteUrl()}/home/${linkToken}` : null;
  const homeQr = homeUrl
    ? await qrSvg(homeUrl, { label: `QR code for ${resident.full_name}'s own page` })
    : null;

  const today = todayIst();
  const history = allocations ?? [];
  const current = history.find(
    (allocation) =>
      allocation.start_date <= today &&
      (allocation.end_date === null || allocation.end_date >= today),
  );
  const status = resident.status as ResidentStatus;
  const isErased = resident.erased_at !== null;
  const canErase = user.role === "owner" && status === "vacated" && !current && !isErased;
  const mentions = canErase ? await getMentions(supabase, hostel.id, resident) : [];
  const bedOptions = vacantBeds.map((bed) => ({ value: bed.id, label: bed.label }));
  const allocatable = status === "active" || status === "notice";
  const feeStatus = residentFeeStatus(invoices, unbilled.has(id));
  // Money still held for someone who has moved out must not be forgotten.
  const movedOut = !current && (history.length > 0 || !allocatable);
  const money = movedOut ? await getResidentMoney(supabase, hostel.id, id) : null;
  const held = money ? money.credit + money.deposit.held : 0;
  // Oldest first, so the payment dialog preselects the longest-owed month.
  const payable = invoices
    .filter((invoice) => invoice.balance - invoice.pendingCheques > 0)
    .reverse()
    .map((invoice) => ({
      id: invoice.id,
      label: formatMonth(invoice.periodMonth),
      balance: invoice.balance - invoice.pendingCheques,
    }));

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <PageHeader
          back={{ href: "/residents", label: "All residents" }}
          title={resident.full_name}
          description={
            NOT_STAYING_LABELS[status] && (
              <span className="inline-flex items-center gap-2">
                <Badge>{NOT_STAYING_LABELS[status]}</Badge>
                {resident.status_changed_at && (
                  <span>since {moment.format(new Date(resident.status_changed_at))}</span>
                )}
              </span>
            )
          }
          actions={
            !isErased && (
              <Link
                href={`/residents/${resident.id}/edit`}
                className={buttonClass({ variant: "secondary" })}
              >
                Edit details
              </Link>
            )
          }
        />
        {registered && <Alert tone="success">Resident registered.</Alert>}
        {updated && <Alert tone="success">Resident details saved.</Alert>}
        {erased && <Alert tone="success">The resident&apos;s personal data has been erased.</Alert>}
        {isErased && !erased && (
          <Alert tone="info">
            This resident&apos;s personal data was erased on{" "}
            {moment.format(new Date(resident.erased_at!))}. Their stays and payments are kept as the
            law requires.
          </Alert>
        )}
      </div>

      <section
        aria-label="Fee status"
        className="panel flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-4 sm:px-6"
      >
        <Badge tone={RESIDENT_FEE_STATUS_TONES[feeStatus]} className="px-2.5 py-1 text-sm!">
          {RESIDENT_FEE_STATUS_LABELS[feeStatus]}
        </Badge>
        {balance.invoiced > 0 && (
          <p className="flex flex-wrap gap-x-5 gap-y-1 text-base font-semibold tabular-nums">
            <span className={balance.outstanding > 0 ? "text-red-700" : "text-slate-600"}>
              {formatPaise(balance.outstanding)} pending
            </span>
            <span className={balance.paid > 0 ? "text-green-700" : "text-slate-600"}>
              {formatPaise(balance.paid)} paid
            </span>
          </p>
        )}
      </section>

      {held > 0 && (
        <p className="text-sm text-slate-900">
          The hostel still holds {formatPaise(held)} of their money.{" "}
          {user.role === "owner" ? (
            <Link
              href={`/residents/${resident.id}/settlement`}
              className="inline-flex min-h-11 items-center font-medium text-brand-700 underline md:min-h-0"
            >
              Settle it
            </Link>
          ) : (
            "Ask the owner to settle it."
          )}
        </p>
      )}

      {!isErased && (
        <Card title="Actions" id="actions-heading">
          <div className="space-y-5">
            <div>
              <h3 className="mb-2 text-sm font-medium text-slate-700">Bed</h3>
              {current ? (
                <StayActions
                  stay={{
                    allocationId: current.id,
                    residentId: resident.id,
                    residentName: resident.full_name,
                    bedLabel: current.beds?.bed_label ?? "",
                    startDate: current.start_date,
                  }}
                  bedOptions={bedOptions}
                  feeSummary={
                    <>
                      <BalanceSentence balance={balance} />
                      <p className="mt-1">
                        Rent for the new bed follows its sharing type unless you set an override.
                        This month&apos;s invoice, if already issued, is not changed; void and
                        generate it again to charge each bed for its nights.
                      </p>
                    </>
                  }
                />
              ) : allocatable ? (
                <AllocateDialog
                  title={`Allocate a bed to ${resident.full_name}`}
                  fixed={{ name: "resident_id", value: resident.id }}
                  choice={{
                    name: "bed_id",
                    label: "Bed",
                    placeholder: "Choose a vacant bed",
                    options: bedOptions,
                    emptyMessage:
                      "There are no vacant beds. Free a bed, or add rooms, before allocating.",
                  }}
                />
              ) : (
                <p className="text-sm text-slate-600">Bring them back before giving them a bed.</p>
              )}
              {(!current || !allocatable) && (
                <div className="mt-3">
                  <ResidentLeft
                    resident={{ id: resident.id, name: resident.full_name }}
                    left={!allocatable}
                  />
                </div>
              )}
            </div>
            <div>
              <h3 className="mb-2 text-sm font-medium text-slate-700">Fees</h3>
              {payable.length > 0 ? (
                <PaymentDialog
                  residentName={resident.full_name}
                  invoices={payable}
                  upiWaiting={upiWaiting.get(resident.id)}
                />
              ) : (
                <p className="text-sm text-slate-600">
                  {balance.outstanding > 0
                    ? "A cheque for the pending amount is waiting to clear."
                    : "Nothing is pending."}
                </p>
              )}
            </div>
          </div>
        </Card>
      )}

      {!isErased && (
        <Card title="Personal and contact" id="personal-heading">
          <Details
            items={[
              ["Mobile", <PhoneLink key="phone" phone={resident.phone} />],
              ["Alternate", <PhoneLink key="alt" phone={resident.alt_phone} />],
              ["Email", resident.email],
              ["Gender", GENDER_LABELS[resident.gender as Gender]],
              ["Date of birth", formatDay(resident.dob)],
              ["Permanent address", resident.permanent_address],
              ["Guardian", resident.guardian_name],
              ["Guardian mobile", <PhoneLink key="guardian" phone={resident.guardian_phone} />],
              ["Joined", formatDay(resident.joining_date)],
              ["Notes", resident.notes],
            ]}
          />
        </Card>
      )}

      <Card title="Room and bed" id="stay-heading">
        {current ? (
          <p className="text-sm text-slate-900">
            Room <span className="font-medium">{current.rooms?.room_number}</span>, bed{" "}
            <span className="font-medium">{current.beds?.bed_label}</span> since{" "}
            {formatDay(current.start_date)}
          </p>
        ) : (
          <p className="text-sm text-slate-600">Not allocated to a bed.</p>
        )}

        <h3 className="mt-6 mb-3 text-sm font-semibold text-slate-900">Allocation history</h3>
        {history.length === 0 ? (
          <p className="text-sm text-slate-600">No allocations yet.</p>
        ) : (
          <Table caption="Allocation history">
            <THead>
              <tr>
                <Th>Bed</Th>
                <Th>From</Th>
                <Th>To</Th>
                <Th>Reason</Th>
              </tr>
            </THead>
            <TBody>
              {history.map((allocation) => (
                <Tr key={allocation.id}>
                  <Td phone="title">{allocation.beds?.bed_label}</Td>
                  <Td label="From">{formatDay(allocation.start_date)}</Td>
                  <Td label="To">
                    {allocation.end_date ? formatDay(allocation.end_date) : "Present"}
                  </Td>
                  <Td label="Reason">
                    {allocation.vacate_reason
                      ? VACATE_REASON_LABELS[allocation.vacate_reason as VacateReason]
                      : "—"}
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      <Card title="Fees" id="fees-heading">
        <ResidentFees balance={balance} invoices={invoices} />
      </Card>

      {!isErased && (
        <Card title="Resident's own page" id="home-heading">
          {homeUrl && (
            <p className="mb-4 text-sm">
              <Link
                href={`/inbox/${resident.id}`}
                className="tap font-medium text-brand-700 underline"
              >
                Write to {resident.full_name}
              </Link>
            </p>
          )}
          {current && allocatable ? (
            <ResidentLinkPanel
              residentId={resident.id}
              residentName={resident.full_name}
              phone={resident.phone}
              hostelName={hostel.name}
              url={homeUrl}
              qrSvg={homeQr}
            />
          ) : (
            <p className="text-sm text-slate-600">
              Available while {resident.full_name} has a bed.
              {homeUrl && " Their earlier link is not working now."}
            </p>
          )}
        </Card>
      )}

      {!isErased && current && allocatable && (
        <ResidentAccountPanel
          hostelId={hostel.id}
          residentId={resident.id}
          residentName={resident.full_name}
          phone={resident.phone!}
          hostelName={hostel.name}
        />
      )}

      {canErase && (
        <section
          aria-labelledby="erase-heading"
          className="rounded-lg border border-red-200 bg-white p-5 sm:p-6"
        >
          <h2 id="erase-heading" className="text-base font-semibold text-red-800">
            Erase personal data
          </h2>
          <p className="mt-1 mb-4 text-sm text-slate-600">
            When a former resident asks to be forgotten (DPDP Act 2023), erase their personal data.
            Financial records stay.
          </p>
          <EraseResidentDialog
            residentId={resident.id}
            name={resident.full_name}
            mentions={mentions}
          />
        </section>
      )}
    </div>
  );
}
