import type { ReactNode } from "react";

import { Alert, Badge, buttonClass, CopyButton, type BadgeTone } from "@/components/ui";
import type { ClaimStatus } from "@/features/upi/queries";
import { formatMonth, formatPaise } from "@/lib/money";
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

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const formatDay = (value: string) => day.format(new Date(value));

const STATUS: Record<ClaimStatus, { label: string; tone: BadgeTone }> = {
  waiting: { label: "Waiting", tone: "warning" },
  confirmed: { label: "Received", tone: "success" },
  rejected: { label: "Not received", tone: "danger" },
};

/** One line for the main menu. */
export function rentDetail({ owed, waiting, invoices }: ResidentRent): string {
  if (owed === 0) return "Nothing to pay";
  if (waiting >= owed) return "Waiting for the hostel to confirm";
  const left = formatPaise(owed - waiting);
  if (invoices.some((invoice) => invoice.overdue)) return `${left} overdue`;
  return invoices[0] ? `${left} due ${formatDay(invoices[0].due_date)}` : `${left} due`;
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="space-y-4 rounded-lg border border-slate-200 bg-white p-5 shadow-xs"
    >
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
}: {
  rent: ResidentRent;
  token: string;
  /** For the note on the payment, e.g. "101 bed A". */
  room: string;
  sent: boolean;
  proofLost: boolean;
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
  const code = link ? await qrSvg(link, { label: "QR code to pay your rent by UPI" }) : null;

  return (
    <>
      {sent && (
        <Alert tone={proofLost ? "warning" : "success"}>
          {proofLost
            ? "We saved your payment details, but the screenshot did not upload. Keep it to show the hostel."
            : "Sent. The hostel will check its bank and confirm. Come back here for your receipt number."}
        </Alert>
      )}

      <section
        aria-label="What you owe"
        className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs"
      >
        <p className="text-sm text-slate-500">You owe</p>
        <p className="text-3xl font-semibold text-slate-900 tabular-nums">
          {formatPaise(rent.owed)}
        </p>
        {rent.waiting > 0 && (
          <p className="mt-1 text-sm text-slate-600">
            {formatPaise(rent.waiting)} is waiting for the hostel to confirm.
          </p>
        )}
        {rent.invoices.length > 0 && (
          <ul className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
            {rent.invoices.map((invoice) => (
              <li key={invoice.number} className="flex justify-between gap-3 py-3 text-sm">
                <span>
                  <span className="block font-medium text-slate-900">
                    {formatMonth(invoice.period_month)}{" "}
                    {invoice.kind === "monthly" ? "rent" : "charges"}
                  </span>
                  <span className={invoice.overdue ? "text-red-700" : "text-slate-600"}>
                    {invoice.overdue ? "Was due" : "Due"} {formatDay(invoice.due_date)}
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
        <Alert tone="info">Ask the hostel office how to pay your rent.</Alert>
      )}

      {rent.upi && link && code && (
        <>
          <Card title="1. Pay the hostel">
            <a href={link} className={buttonClass({ className: "w-full md:hidden" })}>
              Pay {formatPaise(left)} by UPI
            </a>
            <div className="hidden md:block">
              <Code svg={code} />
              <p className="mt-2 text-center text-sm text-slate-600">
                Scan with any UPI app on your phone.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <p className="min-w-0">
                <span className="block text-slate-600">Pay to</span>
                <span className="block font-medium break-words text-slate-900">
                  {rent.upi.payee_name}
                </span>
                <span className="block font-mono text-xs break-all text-slate-700">
                  {rent.upi.vpa}
                </span>
              </p>
              <CopyButton text={rent.upi.vpa} label="Copy UPI ID" />
            </div>
            <p className="text-sm text-slate-600">
              Check that the name in your UPI app is {rent.upi.payee_name} before you pay.
            </p>
            <details className="text-sm md:hidden">
              <summary className="flex min-h-11 cursor-pointer items-center font-medium text-brand-700">
                Pay from another phone
              </summary>
              <Code svg={code} />
            </details>
          </Card>
          <Card title="2. Tell the hostel you paid">
            {/* A new key after each payment clears the form. */}
            <ClaimForm key={rent.claims[0]?.id ?? "first"} token={token} owed={left} />
          </Card>
        </>
      )}
      {rent.owed > 0 && left === 0 && (
        <Alert tone="info">Waiting for the hostel to confirm. You do not need to pay again.</Alert>
      )}

      {rent.claims.length > 0 && (
        <Card title="Your payments">
          <ul className="divide-y divide-slate-100">
            {rent.claims.map((claim) => (
              <li key={claim.id} className="space-y-1 py-3 text-sm first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <span className="font-medium text-slate-900 tabular-nums">
                    {formatPaise(claim.amount)}
                  </span>
                  <Badge tone={STATUS[claim.status].tone}>{STATUS[claim.status].label}</Badge>
                </div>
                <p className="text-slate-600">
                  Paid {formatDay(claim.paid_on)}, reference ending {claim.reference_end}
                </p>
                {claim.receipt_number && (
                  <p className="text-slate-600">
                    Receipt <span className="font-mono">{claim.receipt_number}</span>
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
