import Link from "next/link";
import type { ReactNode } from "react";

import { Alert, Badge, buttonClass, CopyButton, type BadgeTone } from "@/components/ui";
import type { DateFormats, Translate } from "@/features/resident-home/i18n";
import type { ClaimStatus } from "@/features/upi/queries";
import { formatPaise } from "@/lib/money";
import { qrSvg } from "@/lib/qr";

import { upiLink } from "../link";

import { ClaimForm } from "./ClaimForm";

/** What `resident_home` returns about rent. Amounts in paise. */
export interface ResidentRent {
  /** Null while the hostel takes no UPI here. */
  upi: { vpa: string; payee_name: string } | null;
  owed: number;
  /** Sent by the resident and not yet checked by the hostel. */
  waiting: number;
  invoices: {
    number: string;
    kind: "monthly" | "charges";
    period_month: string;
    due_date: string;
    open: number;
    overdue: boolean;
  }[];
  claims: {
    id: string;
    amount: number;
    paid_on: string;
    reference_end: string;
    status: ClaimStatus;
    reject_reason: string | null;
    receipt_number: string | null;
    created_at: string;
  }[];
}

const STATUS: Record<ClaimStatus, { label: string; tone: BadgeTone }> = {
  waiting: { label: "Waiting", tone: "warning" },
  confirmed: { label: "Received", tone: "success" },
  rejected: { label: "Not received", tone: "danger" },
};

/** One line for the main menu. */
export function rentDetail(
  { owed, waiting, invoices }: ResidentRent,
  t: Translate,
  dates: DateFormats,
): string {
  if (owed === 0) return t("Nothing to pay");
  if (waiting >= owed) return t("Waiting for the hostel to confirm");
  const amount = formatPaise(owed - waiting);
  if (invoices.some((invoice) => invoice.overdue)) return t("{amount} overdue", { amount });
  return invoices[0]
    ? t("{amount} due {date}", { amount, date: dates.day(invoices[0].due_date) })
    : t("{amount} due", { amount });
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-4 panel p-5">
      <h2 className="font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

function Code({ svg }: { svg: string }) {
  // Inline SVG made on the server by the qrcode library.
  return <div className="mx-auto size-48 *:size-full" dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** The Rent page: what is owed, how to pay it, and telling the hostel. */
export async function RentPanel({
  rent,
  token,
  room,
  sent,
  proofLost,
  t,
  dates,
}: {
  rent: ResidentRent;
  token: string;
  /** For the note on the payment, e.g. "101 bed A". */
  room: string;
  sent: boolean;
  proofLost: boolean;
  t: Translate;
  dates: DateFormats;
}) {
  const left = Math.max(rent.owed - rent.waiting, 0);
  const link =
    rent.upi && left > 0
      ? upiLink({
          vpa: rent.upi.vpa,
          name: rent.upi.payee_name,
          amountPaise: left,
          note: `Rent room ${room}`,
        })
      : null;
  const code = link ? await qrSvg(link, { label: t("QR code to pay your rent by UPI") }) : null;

  return (
    <>
      {sent && (
        <Alert tone={proofLost ? "warning" : "success"}>
          {proofLost
            ? t(
                "We saved your payment details, but the screenshot did not upload. Keep it to show the hostel.",
              )
            : t(
                "Sent. The hostel will check its bank and confirm. Come back here for your receipt number.",
              )}
        </Alert>
      )}

      <section aria-label={t("What you owe")} className="panel p-5">
        <p className="text-sm text-slate-500">{t("You owe")}</p>
        <p className="text-3xl font-semibold text-slate-900 tabular-nums">
          {formatPaise(rent.owed)}
        </p>
        {rent.waiting > 0 && (
          <p className="mt-1 text-sm text-slate-600">
            {t("{amount} is waiting for the hostel to confirm.", {
              amount: formatPaise(rent.waiting),
            })}
          </p>
        )}
        {rent.invoices.length > 0 && (
          <ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
            {rent.invoices.map((invoice) => (
              <li key={invoice.number} className="flex justify-between gap-3 py-3 text-sm">
                <span>
                  <span className="block font-medium text-slate-900">
                    {t(invoice.kind === "monthly" ? "{month} rent" : "{month} charges", {
                      month: dates.month(invoice.period_month),
                    })}
                  </span>
                  <span className={invoice.overdue ? "text-red-700" : "text-slate-600"}>
                    {t(invoice.overdue ? "Was due {date}" : "Due {date}", {
                      date: dates.day(invoice.due_date),
                    })}
                  </span>
                </span>
                <span className="font-medium text-slate-900 tabular-nums">
                  {formatPaise(invoice.open)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {rent.owed > 0 && !rent.upi && (
        <Alert tone="info">{t("Ask the hostel office how to pay your rent.")}</Alert>
      )}

      {rent.upi && link && code && (
        <>
          <Card title={t("1. Pay the hostel")}>
            <a href={link} className={buttonClass({ className: "w-full md:hidden" })}>
              {t("Pay {amount} by UPI", { amount: formatPaise(left) })}
            </a>
            <div className="hidden md:block">
              <Code svg={code} />
              <p className="mt-2 text-center text-sm text-slate-600">
                {t("Scan with any UPI app on your phone.")}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <p className="min-w-0">
                <span className="block text-slate-600">{t("Pay to")}</span>
                <span className="block font-medium break-words text-slate-900">
                  {rent.upi.payee_name}
                </span>
                <span className="block font-mono text-xs break-all text-slate-700">
                  {rent.upi.vpa}
                </span>
              </p>
              <CopyButton text={rent.upi.vpa} label={t("Copy UPI ID")} copiedLabel={t("Copied")} />
            </div>
            <p className="text-sm text-slate-600">
              {t("Check that the name in your UPI app is {name} before you pay.", {
                name: rent.upi.payee_name,
              })}
            </p>
            <details className="text-sm md:hidden">
              <summary className="flex min-h-11 cursor-pointer items-center font-medium text-brand-700">
                {t("Pay from another phone")}
              </summary>
              <Code svg={code} />
            </details>
          </Card>
          <Card title={t("2. Tell the hostel you paid")}>
            {/* A new key after each payment clears the form. */}
            <ClaimForm key={rent.claims[0]?.id ?? "first"} token={token} owed={left} />
          </Card>
        </>
      )}
      {rent.owed > 0 && left === 0 && (
        <Alert tone="info">
          {t("Waiting for the hostel to confirm. You do not need to pay again.")}
        </Alert>
      )}

      <Link
        href={`/home/${token}/receipts`}
        className={buttonClass({ variant: "secondary", className: "w-full" })}
      >
        {t("See and print your receipts")}
      </Link>

      {rent.claims.length > 0 && (
        <Card title={t("Your payments")}>
          <ul className="divide-y divide-slate-100">
            {rent.claims.map((claim) => (
              <li key={claim.id} className="space-y-1 py-3 text-sm first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <span className="font-medium text-slate-900 tabular-nums">
                    {formatPaise(claim.amount)}
                  </span>
                  <Badge tone={STATUS[claim.status].tone}>{t(STATUS[claim.status].label)}</Badge>
                </div>
                <p className="text-slate-600">
                  {t("Paid {date}, reference ending {end}", {
                    date: dates.day(claim.paid_on),
                    end: claim.reference_end,
                  })}
                </p>
                {claim.receipt_number && (
                  <p className="text-slate-600">
                    {t("Receipt {number}", { number: claim.receipt_number })}
                  </p>
                )}
                {claim.reject_reason && (
                  <p className="break-words text-red-700">{claim.reject_reason}</p>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
