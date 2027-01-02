import Link from "next/link";

import { Badge, buttonClass } from "@/components/ui";
import { formatPaise } from "@/lib/money";

import { paymentStatus, PAYMENT_STATUS_LABELS, PAYMENT_STATUS_TONES } from "../options";
import type { InvoiceRow } from "../queries";

/**
 * Paid or Pending. A part-paid invoice gets a red "Partial pending" button
 * instead, which opens it to show what came in and what is left.
 */
export function PaymentStatus({ invoice }: { invoice: InvoiceRow }) {
  if (paymentStatus(invoice) !== "partial") return <PaymentStatusBadge invoice={invoice} />;
  return (
    <Link
      href={`/fees/${invoice.id}`}
      className={buttonClass({ variant: "danger", size: "sm", className: "whitespace-nowrap" })}
    >
      {PAYMENT_STATUS_LABELS.partial}{" "}
      <span className="sr-only">
        for {invoice.residentName}: {formatPaise(invoice.paid)} of {formatPaise(invoice.amount)}{" "}
        paid
      </span>
    </Link>
  );
}

/** The same without the link, for the invoice's own page. */
export function PaymentStatusBadge({
  invoice,
}: {
  invoice: Pick<InvoiceRow, "status" | "paid" | "balance">;
}) {
  const status = paymentStatus(invoice);
  return <Badge tone={PAYMENT_STATUS_TONES[status]}>{PAYMENT_STATUS_LABELS[status]}</Badge>;
}
