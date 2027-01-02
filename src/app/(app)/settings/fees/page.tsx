import type { Metadata } from "next";

import Link from "next/link";

import { PageHeader } from "@/components/shell/PageHeader";
import { Alert, Badge, buttonClass, Table, TBody, Td, Th, THead, Tr } from "@/components/ui";
import {
  FeeHeadRateForm,
  FeeHeadToggle,
  GstRateForm,
  NewFeeHeadForm,
} from "@/features/fees/components/FeeHeadForms";
import { RateForm } from "@/features/fees/components/RateForm";
import { FEE_HEAD_BILLING_LABELS } from "@/features/fees/options";
import { ApplyLateFeesButton, LateFeeRuleForm } from "@/features/fees/components/ChargeForms";
import { GenerateInvoicesForm } from "@/features/fees/components/GenerateInvoicesForm";
import { StopDepositButton } from "@/features/fees/components/MoneyForms";
import {
  getDepositAmounts,
  getElectricityRate,
  getFeeHeads,
  getLateFeeRule,
  getRates,
  getWaitingCharges,
  type FeeHead,
} from "@/features/fees/queries";
import { SHARING_TYPE_LABELS } from "@/features/rooms/options";
import { requireActiveHostel } from "@/lib/hostels/active";
import { formatPaise, paiseToInput, shiftMonth } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { todayIst } from "@/lib/validation";
import { SHARING_TYPES } from "@/types";

export const metadata: Metadata = { title: "Fee settings" };

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const formatDay = (value: string) => day.format(new Date(value));

/** What a charge costs today: one amount, or one per sharing type. */
function currentPrice(head: FeeHead): string {
  if (head.current.length === 0) return "No rate set";
  return head.current
    .map((rate) =>
      rate.sharingType
        ? `${SHARING_TYPE_LABELS[rate.sharingType]} ${formatPaise(rate.amount)}`
        : formatPaise(rate.amount),
    )
    .join(" · ");
}

/**
 * Monthly rent per sharing type, with effective dates (E7-T2), and every
 * other charge the hostel makes (E13-T1).
 */
export default async function FeeSettingsPage() {
  const { user, hostel } = await requireActiveHostel();
  const supabase = await createClient();
  const [{ history, summaries }, heads, lateFees, deposits, tax, unitRate, waiting] =
    await Promise.all([
      getRates(supabase, hostel.id),
      getFeeHeads(supabase, hostel.id),
      getLateFeeRule(supabase, hostel.id),
      getDepositAmounts(supabase, hostel.id),
      supabase
        .from("hostels")
        .select("gstin, rent_gst_rate_bps, rent_sac_code")
        .eq("id", hostel.id)
        .single(),
      getElectricityRate(supabase, hostel.id),
      getWaitingCharges(supabase, hostel.id, 1),
    ]);
  if (tax.error) throw tax.error;
  const isOwner = user.role === "owner";

  // Sharing types with rooms but no rate today would go unbilled.
  const unpriced = summaries.filter((summary) => summary.rooms > 0 && !summary.current);
  const inUse = summaries.filter((summary) => summary.rooms > 0 || summary.current);

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="Fee settings"
        description="Monthly rent for each sharing type. Invoices use the rate in force on the 1st of the month."
      />

      {unpriced.length > 0 && (
        <Alert tone="warning" title="Some rooms have no rate">
          {unpriced
            .map(
              (summary) =>
                `${SHARING_TYPE_LABELS[summary.sharingType]} (${summary.rooms} ${summary.rooms === 1 ? "room" : "rooms"})`,
            )
            .join(", ")}{" "}
          {unpriced.length === 1 ? "has" : "have"} no rate for today. Residents in these rooms are
          not billed unless their allocation has a rent override.
        </Alert>
      )}

      <section aria-labelledby="bill" className="panel p-5 sm:p-6">
        <h2 id="bill" className="mb-4 scroll-mt-4 text-base font-semibold text-slate-900">
          Bill the month
        </h2>
        {isOwner ? (
          <GenerateInvoicesForm
            currentMonth={todayIst().slice(0, 7)}
            meteredElectricity={unitRate !== null}
          />
        ) : (
          <p className="text-sm text-slate-600">The hostel owner bills each month.</p>
        )}
        {isOwner && lateFees?.active && (
          <div className="mt-5 border-t border-slate-200 pt-5">
            <p className="mb-3 text-sm text-slate-600">
              Late fees are applied every night. Apply them now to see today&apos;s on the residents
              who owe them.
            </p>
            <ApplyLateFeesButton />
          </div>
        )}
        <div className="mt-5 flex flex-wrap gap-3 border-t border-slate-200 pt-5">
          <Link href="/fees/charges" className={buttonClass({ variant: "secondary" })}>
            Extra charges waiting ({waiting?.total ?? 0})
          </Link>
          <Link href="/fees/electricity" className={buttonClass({ variant: "secondary" })}>
            Electricity readings
          </Link>
        </div>
      </section>

      <section aria-labelledby="current-rates" className="panel p-5 sm:p-6">
        <h2 id="current-rates" className="mb-4 text-base font-semibold text-slate-900">
          Current rates
        </h2>
        {inUse.length === 0 ? (
          <p className="text-sm text-slate-600">
            No rates yet. Add rooms, then set the monthly rent for each sharing type.
          </p>
        ) : (
          <Table caption="Current rates">
            <THead>
              <tr>
                <Th>Sharing type</Th>
                <Th>Rooms</Th>
                <Th>Monthly rent</Th>
                <Th>Since</Th>
                <Th>Next change</Th>
              </tr>
            </THead>
            <TBody>
              {inUse.map((summary) => (
                <Tr key={summary.sharingType}>
                  <Td phone="title" className="font-medium">
                    {SHARING_TYPE_LABELS[summary.sharingType]}
                  </Td>
                  <Td label="Rooms">{summary.rooms}</Td>
                  <Td label="Monthly rent">
                    {summary.current ? (
                      formatPaise(summary.current.monthlyAmount)
                    ) : (
                      <Badge tone="warning">No rate</Badge>
                    )}
                  </Td>
                  <Td label="Since">
                    {summary.current ? formatDay(summary.current.effectiveFrom) : "—"}
                  </Td>
                  <Td label="Next change">
                    {summary.upcoming
                      ? `${formatPaise(summary.upcoming.monthlyAmount)} from ${formatDay(summary.upcoming.effectiveFrom)}`
                      : "—"}
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
      </section>

      {isOwner ? (
        <section aria-labelledby="set-rate" className="panel p-5 sm:p-6">
          <h2 id="set-rate" className="text-base font-semibold text-slate-900">
            Set a rate
          </h2>
          <p className="mt-1 mb-4 text-sm text-slate-600">
            A new rate replaces the current one from its start date. To correct a rate, enter it
            again with the same start date. Invoices already issued never change.
          </p>
          <RateForm defaultFrom={shiftMonth(todayIst(), 0)} />
        </section>
      ) : (
        <Alert tone="info">Only the hostel owner can change rates.</Alert>
      )}

      <section aria-labelledby="other-charges" className="panel p-5 sm:p-6">
        <h2 id="other-charges" className="text-base font-semibold text-slate-900">
          Other charges
        </h2>
        <p className="mt-1 mb-4 text-sm text-slate-600">
          Mess, maintenance, Wi-Fi and anything else besides rent. Monthly charges are added to
          every invoice, for the nights held. To stop one for everyone, press Stop billing.
        </p>
        {heads.length === 0 ? (
          <p className="text-sm text-slate-600">No other charges yet.</p>
        ) : (
          <Table caption="Charges">
            <THead>
              <tr>
                <Th>Charge</Th>
                <Th>Billed</Th>
                <Th>Today</Th>
                <Th>Status</Th>
                {isOwner && (
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                )}
              </tr>
            </THead>
            <TBody>
              {heads.map((head) => (
                <Tr key={head.id}>
                  <Td phone="title" className="font-medium">
                    {head.name}
                  </Td>
                  <Td label="Billed">{FEE_HEAD_BILLING_LABELS[head.billing]}</Td>
                  <Td label="Today" className="whitespace-normal">
                    {head.current.length === 0 ? (
                      <Badge tone="warning">No rate set</Badge>
                    ) : (
                      currentPrice(head)
                    )}
                  </Td>
                  <Td label="Status">
                    <Badge tone={head.active ? "success" : "neutral"}>
                      {head.active ? "Billed" : "Stopped"}
                    </Badge>
                  </Td>
                  {isOwner && (
                    <Td phone="actions" className="text-right">
                      <FeeHeadToggle head={head} />
                    </Td>
                  )}
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
        {isOwner && (
          <div className="mt-6 space-y-6 border-t border-slate-200 pt-6">
            <NewFeeHeadForm />
            {heads.length > 0 && (
              <FeeHeadRateForm
                heads={heads.map(({ id, name }) => ({ id, name }))}
                defaultFrom={shiftMonth(todayIst(), 0)}
              />
            )}
          </div>
        )}
      </section>

      {Object.keys(deposits).length > 0 && (
        <section aria-labelledby="deposits" className="panel p-5 sm:p-6">
          <h2 id="deposits" className="text-base font-semibold text-slate-900">
            Security deposits
          </h2>
          <p className="mt-1 mb-4 text-sm text-slate-600">
            Asked for when a resident first gets a bed, by the room&apos;s sharing type. Deposits
            are held for the resident and never counted as rent.
          </p>
          <ul className="space-y-1 text-sm">
            {SHARING_TYPES.filter((type) => deposits[type] !== undefined).map((type) => (
              <li key={type} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {SHARING_TYPE_LABELS[type]}:{" "}
                  <span className="font-medium tabular-nums">{formatPaise(deposits[type]!)}</span>
                </span>
                {isOwner && <StopDepositButton type={type} label={SHARING_TYPE_LABELS[type]} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="late-fees" className="panel p-5 sm:p-6">
        <h2 id="late-fees" className="text-base font-semibold text-slate-900">
          Late fees
        </h2>
        <p className="mt-1 mb-4 text-sm text-slate-600">
          {lateFees?.active
            ? `${lateFees.kind === "fixed" ? formatPaise(lateFees.amount) : `${formatPaise(lateFees.amount)} a day, up to ${formatPaise(lateFees.cap ?? 0)},`} once an invoice is ${lateFees.graceDays} ${lateFees.graceDays === 1 ? "day" : "days"} past its due date.`
            : "No late fees are charged."}
        </p>
        {isOwner && (
          <LateFeeRuleForm
            rule={
              lateFees && {
                graceDays: lateFees.graceDays,
                kind: lateFees.kind,
                amount: paiseToInput(lateFees.amount),
                cap: lateFees.cap === null ? "" : paiseToInput(lateFees.cap),
                active: lateFees.active,
              }
            }
          />
        )}
      </section>

      <section aria-labelledby="gst" className="panel p-5 sm:p-6">
        <h2 id="gst" className="text-base font-semibold text-slate-900">
          GST
        </h2>
        <p className="mt-1 mb-4 text-sm text-slate-600">
          {tax.data.gstin
            ? "Your prices already include GST, so a rate never changes what a resident owes: the invoice shows how much of it is tax. Ask your accountant which rates and SAC codes apply."
            : "Only for GST-registered hostels. Add your GSTIN in the Hostel settings first."}
        </p>
        {tax.data.gstin && (
          <>
            <ul className="mb-4 space-y-1 text-sm">
              {[
                {
                  id: "rent",
                  name: "Rent",
                  gstRateBps: tax.data.rent_gst_rate_bps,
                  sacCode: tax.data.rent_sac_code,
                },
                ...heads,
              ].map((item) => (
                <li key={item.id}>
                  {item.name}:{" "}
                  <span className="font-medium tabular-nums">
                    {item.gstRateBps ? `${item.gstRateBps / 100}%` : "no GST"}
                  </span>
                  {item.sacCode && ` · SAC ${item.sacCode}`}
                </li>
              ))}
            </ul>
            {isOwner && <GstRateForm heads={heads.map(({ id, name }) => ({ id, name }))} />}
          </>
        )}
      </section>

      {history.length > 0 && (
        <section aria-labelledby="rate-history">
          <h2 id="rate-history" className="mb-3 text-base font-semibold text-slate-900">
            Rate history
          </h2>
          <Table caption="Rate history">
            <THead>
              <tr>
                <Th>Sharing type</Th>
                <Th>Monthly rent</Th>
                <Th>From</Th>
                <Th>To</Th>
              </tr>
            </THead>
            <TBody>
              {history.map((rate) => (
                <Tr key={rate.id}>
                  <Td phone="title">{SHARING_TYPE_LABELS[rate.sharingType]}</Td>
                  <Td label="Monthly rent">{formatPaise(rate.monthlyAmount)}</Td>
                  <Td label="From">{formatDay(rate.effectiveFrom)}</Td>
                  <Td label="To">
                    {rate.effectiveTo ? formatDay(rate.effectiveTo) : "Until changed"}
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </section>
      )}
    </div>
  );
}
