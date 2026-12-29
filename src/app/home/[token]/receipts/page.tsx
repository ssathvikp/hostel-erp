import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { buttonClass } from "@/components/ui";
import { DocumentHeader } from "@/features/fees/components/InvoiceDocument";
import { PrintButton } from "@/features/fees/components/PrintButton";
import { PAYMENT_MODE_LABELS } from "@/features/fees/options";
import { translator } from "@/features/resident-home/i18n";
import { getLanguage } from "@/features/resident-home/i18n/server";
import { getHomeReceipts } from "@/features/resident-home/queries";
import { paymentYears, type HomePayment } from "@/features/resident-home/receipts";
import { formatMonth, formatPaise } from "@/lib/money";

export const metadata: Metadata = {
  title: "Your receipts",
  // The address is the resident's key: keep it out of search engines and referrers.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export const dynamic = "force-dynamic";

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const formatDay = (value: string) => day.format(new Date(value));

const paidFor = (payment: HomePayment) =>
  `${formatMonth(payment.period_month)} ${payment.kind === "monthly" ? "rent" : "charges"}`;

/**
 * What the resident has paid in a financial year, to print or keep as a PDF:
 * all of it, or one payment with `?payment=<id>`. The buttons are in their
 * language; the paper is in English, for whoever they hand it to.
 */
export default async function HomeReceiptsPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const query = await searchParams;
  const [receipts, { language, dictionary }] = await Promise.all([
    getHomeReceipts(token),
    getLanguage(),
  ]);
  if (!receipts) notFound();
  const t = translator(dictionary);
  const base = `/home/${token}/receipts`;
  const years = paymentYears(receipts.payments);
  const single = receipts.payments.find((payment) => payment.id === query.payment);
  const year = years.find(({ start }) => String(start) === query.year) ?? years[0];

  return (
    <main lang={language} className="mx-auto min-h-dvh max-w-[210mm] space-y-4 px-4 py-6 print:p-0">
      <div className="space-y-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={single ? base : `/home/${token}?view=rent`}
            className="inline-flex min-h-11 items-center text-sm font-medium text-brand-700 underline"
          >
            ← {single ? t("All receipts") : t("Rent")}
          </Link>
          {year && <PrintButton label={t("Print or save as PDF")} />}
        </div>
        {!single && years.length > 1 && (
          <nav aria-label={t("Year")} className="flex flex-wrap gap-2">
            {years.map(({ start, label }) => (
              <Link
                key={start}
                href={`${base}?year=${start}`}
                aria-current={start === year?.start ? "page" : undefined}
                className={buttonClass({
                  variant: start === year?.start ? "primary" : "secondary",
                })}
              >
                {label}
              </Link>
            ))}
          </nav>
        )}
        {year && (
          <p className="text-sm text-slate-600">
            {t(
              "Claiming house rent from your employer? They may also ask for the owner's PAN. The hostel office can give it to you.",
            )}
          </p>
        )}
      </div>

      {!year ? (
        <p className="panel p-5 text-sm text-slate-600">
          {t("No payments yet. Each one shows here once the hostel has received it.")}
        </p>
      ) : (
        <article
          lang="en"
          className="space-y-6 panel p-5 text-slate-900 sm:p-8 print:rounded-none print:border-0 print:p-0 print:shadow-none"
        >
          {single ? (
            <>
              <DocumentHeader
                hostel={receipts.hostel}
                title="Payment receipt"
                number={single.number ?? PAYMENT_MODE_LABELS[single.mode]}
              />
              <p className="text-sm">
                Received from <span className="font-medium">{receipts.resident_name}</span> the sum
                of <span className="font-semibold">{formatPaise(single.amount)}</span> by{" "}
                {PAYMENT_MODE_LABELS[single.mode]} on {formatDay(single.paid_at)}
                {single.reference && <> (reference {single.reference})</>}, for {paidFor(single)},
                invoice <span className="font-mono">{single.invoice_number}</span>.
              </p>
            </>
          ) : (
            <>
              <DocumentHeader
                hostel={receipts.hostel}
                title="Payments received"
                number={year.label}
              />
              <p className="text-sm">
                Received from <span className="font-medium">{receipts.resident_name}</span>, room{" "}
                {receipts.room_number}, bed {receipts.bed_label}, between 1 April {year.start} and
                31 March {year.start + 1}.
              </p>
              <ul className="divide-y divide-slate-200 border-y border-slate-300 text-sm">
                {year.payments.map((payment) => (
                  <li
                    key={payment.id}
                    className="flex items-start justify-between gap-4 py-2.5 break-inside-avoid"
                  >
                    <span className="min-w-0">
                      <span className="block font-medium">{paidFor(payment)}</span>
                      <span className="block text-slate-600">
                        {formatDay(payment.paid_at)}, {PAYMENT_MODE_LABELS[payment.mode]}
                      </span>
                      {payment.number && (
                        <Link
                          href={`${base}?payment=${payment.id}`}
                          className="inline-block py-1 font-mono text-xs text-brand-700 underline print:text-slate-700 print:no-underline"
                        >
                          {payment.number}
                        </Link>
                      )}
                    </span>
                    <span className="font-medium tabular-nums">{formatPaise(payment.amount)}</span>
                  </li>
                ))}
              </ul>
              <p className="flex justify-between gap-4 font-semibold">
                <span>Total</span>
                <span className="tabular-nums">{formatPaise(year.total)}</span>
              </p>
            </>
          )}
        </article>
      )}
    </main>
  );
}
