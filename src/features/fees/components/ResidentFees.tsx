import Link from "next/link";

import { focusRing } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatMonth, formatPaise } from "@/lib/money";

import { PAYMENT_MODE_LABELS } from "../options";
import type { InvoiceWithPayments, PaymentRow, ResidentBalance } from "../queries";
import { PaymentStatus } from "./PaymentStatus";

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const formatDay = (value: string) => day.format(new Date(value));

/** Bills shown at once; older ones open on request. */
const SHOWN = 6;

const textLink = cn(
  "inline-flex min-h-11 items-center font-medium text-brand-700 hover:underline md:min-h-0",
  focusRing,
);

/** What the resident owes, in one sentence. Shown before a transfer is confirmed (E6-T4). */
export function BalanceSentence({ balance }: { balance: ResidentBalance }) {
  if (balance.outstanding === 0) {
    return <p>No fees are pending.</p>;
  }
  return (
    <p>
      <span className="font-semibold">{formatPaise(balance.outstanding)}</span> is pending across{" "}
      {balance.openInvoices} {balance.openInvoices === 1 ? "invoice" : "invoices"}. It stays with
      the resident after the move; settle it before or after as agreed.
    </p>
  );
}

/** Each month's bill with its payments (E7-T5). The profile shows the totals above it. */
export function ResidentFees({
  balance,
  invoices,
}: {
  balance: ResidentBalance;
  invoices: readonly InvoiceWithPayments[];
}) {
  const earlier = invoices.slice(SHOWN);
  return (
    <div className="space-y-5">
      {balance.advance > 0 && (
        <p className="text-sm text-slate-700">
          {formatPaise(balance.advance)} is paid in advance. It comes off the next bill.
        </p>
      )}

      {invoices.length === 0 ? (
        <p className="text-sm text-slate-600">No bills yet.</p>
      ) : (
        <ul aria-label="Fee history" className="space-y-3">
          {invoices.slice(0, SHOWN).map((invoice) => (
            <Bill key={invoice.id} invoice={invoice} />
          ))}
        </ul>
      )}
      {earlier.length > 0 && (
        <details>
          <summary
            className={cn("min-h-11 cursor-pointer py-3 font-medium text-brand-700", focusRing)}
          >
            Earlier bills ({earlier.length})
          </summary>
          <ul aria-label="Earlier bills" className="mt-2 space-y-3">
            {earlier.map((invoice) => (
              <Bill key={invoice.id} invoice={invoice} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Bill({ invoice }: { invoice: InvoiceWithPayments }) {
  const isVoid = invoice.status === "void";
  const title =
    formatMonth(invoice.periodMonth) + (invoice.kind === "charges" ? ", extra charges" : "");
  return (
    <li className={cn("panel p-4 text-sm", isVoid ? "text-slate-600" : "text-slate-700")}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-semibold text-slate-900">{title}</h3>
        <PaymentStatus invoice={invoice} />
      </div>
      <p className="mt-1 tabular-nums">
        {isVoid ? (
          <>
            <s>{formatPaise(invoice.amount)}</s> Void: {invoice.voidReason}
          </>
        ) : (
          <>
            Bill {formatPaise(invoice.amount)}
            {invoice.balance > 0 && (
              <>
                , paid {formatPaise(invoice.paid)},{" "}
                <span className="font-semibold text-red-700">
                  {formatPaise(invoice.balance)} pending
                </span>
                , due {formatDay(invoice.dueDate)}
              </>
            )}
          </>
        )}
      </p>

      {invoice.payments.length > 0 && (
        <ul
          aria-label={`Payments for ${title}`}
          className="mt-3 divide-y divide-slate-200 border-t border-slate-200"
        >
          {invoice.payments.map((payment) => (
            <Payment key={payment.id} payment={payment} invoiceId={invoice.id} />
          ))}
        </ul>
      )}
      <Link
        href={`/fees/${invoice.id}`}
        aria-label={`Invoice for ${title}${isVoid ? " (void)" : ""}`}
        className={cn(textLink, "md:mt-2")}
      >
        View bill
      </Link>
    </li>
  );
}

/** Why a payment does not count, when it does not. */
function notCounted(payment: PaymentRow): string | null {
  if (payment.voidedAt) {
    return `${payment.cheque?.bounced ? "Bounced" : "Void"}: ${payment.voidReason}`;
  }
  return payment.cheque && !payment.cheque.clearedOn ? "Not cleared yet" : null;
}

function Payment({ payment, invoiceId }: { payment: PaymentRow; invoiceId: string }) {
  const note = notCounted(payment);
  const amount = formatPaise(payment.amount);
  return (
    <li className="flex items-center justify-between gap-3 py-1 md:py-2">
      <div className="min-w-0">
        {formatDay(payment.paidAt)}, {PAYMENT_MODE_LABELS[payment.mode]}
        {note && <span className="block break-words text-slate-600">{note}</span>}
      </div>
      <div className="flex shrink-0 items-center gap-4">
        {/* Credit and deposit were receipted when the money came in. */}
        {payment.number && !payment.voidedAt && (
          <Link
            href={`/fees/${invoiceId}/print?payment=${payment.id}`}
            aria-label={`Receipt for ${amount} on ${formatDay(payment.paidAt)}`}
            className={textLink}
          >
            Receipt
          </Link>
        )}
        <span className="min-w-16 text-right font-medium tabular-nums">
          {payment.voidedAt ? <s>{amount}</s> : amount}
        </span>
      </div>
    </li>
  );
}
