import { SHARING_TYPE_LABELS } from "@/features/rooms/options";
import { formatMonth, formatPaise } from "@/lib/money";

import { PAYMENT_MODE_LABELS, PAYMENT_STATUS_LABELS, paymentStatus } from "../options";
import type { InvoiceDetail, PaymentRow } from "../queries";

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const formatDay = (value: string) => day.format(new Date(value.slice(0, 10)));
const issued = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

export interface Letterhead {
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  phone: string;
  email: string | null;
  gstin: string | null;
}

export function DocumentHeader({
  hostel,
  title,
  number,
}: {
  hostel: Letterhead;
  title: string;
  number: string;
}) {
  const address = [hostel.address, hostel.city, hostel.state, hostel.pincode]
    .filter(Boolean)
    .join(", ");
  return (
    <header className="flex flex-col justify-between gap-x-6 gap-y-3 border-b sm:flex-row sm:items-start print:flex-row border-slate-300 pb-5">
      <div className="min-w-0">
        <p className="text-xl font-semibold text-slate-900">{hostel.name}</p>
        {address && <p className="mt-1 text-sm text-slate-600">{address}</p>}
        <p className="text-sm text-slate-600">
          {hostel.phone}
          {hostel.email && ` · ${hostel.email}`}
        </p>
        {hostel.gstin && <p className="text-sm text-slate-600">GSTIN {hostel.gstin}</p>}
      </div>
      <div className="shrink-0 sm:text-right print:text-right">
        <p className="text-lg font-semibold text-slate-900">{title}</p>
        <p className="mt-1 font-mono text-sm text-slate-700">{number}</p>
      </div>
    </header>
  );
}

function Party({ invoice }: { invoice: InvoiceDetail }) {
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-1 text-sm sm:grid-cols-4">
      <dt className="text-slate-500">Resident</dt>
      <dd className="font-medium text-slate-900">{invoice.residentName}</dd>
      <dt className="text-slate-500">Mobile</dt>
      <dd className="text-slate-900">{invoice.residentPhone || "—"}</dd>
      <dt className="text-slate-500">Room / bed</dt>
      <dd className="text-slate-900">{invoice.bedLabel ?? invoice.roomNumber ?? "—"}</dd>
      <dt className="text-slate-500">Period</dt>
      <dd className="text-slate-900">{formatMonth(invoice.periodMonth)}</dd>
      <dt className="text-slate-500">Issued</dt>
      <dd className="text-slate-900">{issued.format(new Date(invoice.issuedAt))}</dd>
      <dt className="text-slate-500">Due by</dt>
      <dd className="text-slate-900">{formatDay(invoice.dueDate)}</dd>
    </dl>
  );
}

function Money({
  label,
  value,
  strong,
  total,
}: {
  label: string;
  value: number;
  strong?: boolean;
  /** The closing line, ruled off from the rows above. */
  total?: boolean;
}) {
  const className = [
    "flex justify-between",
    strong && "font-semibold",
    total && "border-t border-slate-300 pt-1",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={className}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{formatPaise(value)}</dd>
    </div>
  );
}

/** The rent line, with one row per stay showing how it was reached. */
function RentRows({
  amount,
  stays,
  periodMonth,
  daysInMonth,
}: {
  amount: number;
  stays: InvoiceDetail["breakdown"];
  periodMonth: string;
  daysInMonth: number;
}) {
  if (stays.length === 0) {
    return (
      <tr className="border-b border-slate-200">
        <td className="py-2">Rent for {formatMonth(periodMonth)}</td>
        <td className="py-2">—</td>
        <td className="py-2 text-right">—</td>
        <td className="py-2 text-right tabular-nums">{formatPaise(amount)}</td>
      </tr>
    );
  }
  return (
    <>
      {stays.map((stay, index) => (
        <tr
          key={stay.allocation_id}
          className={index === stays.length - 1 ? "border-b border-slate-200" : undefined}
        >
          <td className="py-2">
            Rent: bed {stay.bed_label} ({SHARING_TYPE_LABELS[stay.sharing_type]}),{" "}
            {formatDay(stay.from)} to {formatDay(stay.to)}
            {stay.rate_source === "override" && (
              <span className="text-slate-500"> · agreed rent</span>
            )}
          </td>
          <td className="py-2">
            {stay.nights} of {daysInMonth}
          </td>
          <td className="py-2 text-right tabular-nums">{formatPaise(stay.monthly_rate)}</td>
          <td className="py-2 text-right tabular-nums">
            {index === stays.length - 1 ? formatPaise(amount) : ""}
          </td>
        </tr>
      ))}
    </>
  );
}

/**
 * The printable invoice (E7-T7): letterhead, resident, the month's charges
 * with how they were reached, payments received and the balance.
 */
export function InvoiceDocument({
  hostel,
  invoice,
}: {
  hostel: Letterhead;
  invoice: InvoiceDetail;
}) {
  const live = invoice.payments.filter((payment) => !payment.voidedAt);
  const taxes = taxRows(invoice.lines);
  const title = taxes.length > 0 ? "Tax invoice" : "Invoice";
  const [year, month] = invoice.periodMonth.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  return (
    <article className="space-y-6 text-slate-900">
      <DocumentHeader
        hostel={hostel}
        title={invoice.status === "void" ? `${title} (void)` : title}
        number={invoice.number}
      />
      {invoice.status === "void" && (
        <p className="rounded border border-red-300 px-3 py-2 text-sm text-red-800">
          This invoice was voided: {invoice.voidReason}
        </p>
      )}
      <Party invoice={invoice} />

      <table className="w-full text-sm [&_:is(th,td):not(:first-child)]:pl-3">
        <thead>
          <tr className="border-b border-slate-300 text-left text-slate-600">
            <th className="py-2 font-medium">Description</th>
            <th className="py-2 font-medium">Nights</th>
            <th className="py-2 text-right font-medium">Monthly rate</th>
            <th className="py-2 text-right font-medium">Amount</th>
          </tr>
        </thead>
        <tbody>
          {invoice.lines.map((line) =>
            line.kind === "rent" ? (
              <RentRows
                key={line.position}
                amount={line.amount}
                stays={invoice.breakdown}
                periodMonth={invoice.periodMonth}
                daysInMonth={daysInMonth}
              />
            ) : (
              <tr key={line.position} className="border-b border-slate-200">
                <td className="py-2 wrap-anywhere">{line.description}</td>
                <td className="py-2">
                  {line.detail.nights !== undefined
                    ? `${line.detail.nights} of ${daysInMonth}`
                    : "—"}
                </td>
                <td className="py-2 text-right tabular-nums">
                  {line.detail.monthly_rate !== undefined
                    ? formatPaise(line.detail.monthly_rate)
                    : "—"}
                </td>
                <td className="py-2 text-right tabular-nums">{formatPaise(line.amount)}</td>
              </tr>
            ),
          )}
        </tbody>
      </table>
      {invoice.breakdown.some((line) => line.nights < daysInMonth) && (
        <p className="text-xs text-slate-500">
          Part months are charged for the nights held: monthly rate × nights ÷ {daysInMonth}.
        </p>
      )}

      <div className="flex flex-col items-end gap-1">
        <dl className="w-full max-w-xs space-y-1 text-sm">
          <Money label="Amount" value={invoice.amount} strong />
          <Money label="Paid" value={invoice.status === "void" ? 0 : invoice.paid} />
          <Money label="Balance due" value={invoice.balance} strong total />
        </dl>
        {invoice.status !== "void" && (
          <p className="text-xs text-slate-500">
            Status: {PAYMENT_STATUS_LABELS[paymentStatus(invoice)]}
          </p>
        )}
      </div>

      {taxes.length > 0 && <TaxTable rows={taxes} />}

      {live.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold">Payments received</h2>
          <PaymentTable payments={live} />
        </section>
      )}
    </article>
  );
}

interface TaxRow {
  sac: string | null;
  rateBps: number;
  total: number;
  cgst: number;
  sgst: number;
}

/** The invoice's taxed lines added up by SAC and rate. */
function taxRows(lines: InvoiceDetail["lines"]): TaxRow[] {
  const rows = new Map<string, TaxRow>();
  for (const line of lines) {
    if (line.gst_rate_bps === 0) continue;
    const key = `${line.sac_code}:${line.gst_rate_bps}`;
    const row = rows.get(key) ?? {
      sac: line.sac_code,
      rateBps: line.gst_rate_bps,
      total: 0,
      cgst: 0,
      sgst: 0,
    };
    row.total += line.amount;
    row.cgst += line.cgst;
    row.sgst += line.sgst;
    rows.set(key, row);
  }
  return [...rows.values()];
}

function TaxTable({ rows }: { rows: readonly TaxRow[] }) {
  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold">GST included in the amount</h2>
      <table className="w-full text-sm [&_:is(th,td):not(:first-child)]:pl-3">
        <thead>
          <tr className="border-b border-slate-300 text-left text-slate-600">
            <th className="py-2 font-medium">SAC</th>
            <th className="py-2 text-right font-medium">Taxable value</th>
            <th className="py-2 text-right font-medium">CGST</th>
            <th className="py-2 text-right font-medium">SGST</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.sac}:${row.rateBps}`} className="border-b border-slate-200">
              <td className="py-2 font-mono">{row.sac ?? "—"}</td>
              <td className="py-2 text-right tabular-nums">
                {formatPaise(row.total - row.cgst - row.sgst)}
              </td>
              {[row.cgst, row.sgst].map((tax, i) => (
                <td key={i} className="py-2 text-right tabular-nums">
                  {formatPaise(tax)} <span className="text-slate-500">at {row.rateBps / 200}%</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function PaymentTable({ payments }: { payments: readonly PaymentRow[] }) {
  return (
    <table className="w-full text-sm [&_:is(th,td):not(:first-child)]:pl-3">
      <thead>
        <tr className="border-b border-slate-300 text-left text-slate-600">
          <th className="py-2 font-medium">Date</th>
          <th className="py-2 font-medium">Mode</th>
          <th className="py-2 font-medium">Reference</th>
          <th className="py-2 text-right font-medium">Amount</th>
        </tr>
      </thead>
      <tbody>
        {payments.map((payment) => (
          <tr key={payment.id} className="border-b border-slate-200">
            <td className="py-2">{formatDay(payment.paidAt)}</td>
            <td className="py-2">
              {PAYMENT_MODE_LABELS[payment.mode]}
              {payment.cheque && !payment.cheque.clearedOn && " (not cleared, not counted as paid)"}
            </td>
            <td className="py-2 wrap-anywhere">{payment.reference ?? "—"}</td>
            <td className="py-2 text-right tabular-nums">{formatPaise(payment.amount)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** A receipt for one payment (E7-T7): what was received, against which invoice, and what remains. */
export function ReceiptDocument({
  hostel,
  invoice,
  payment,
}: {
  hostel: Letterhead;
  invoice: InvoiceDetail;
  payment: PaymentRow;
}) {
  return (
    <article className="space-y-6 text-slate-900">
      <DocumentHeader
        hostel={hostel}
        title={payment.voidedAt ? "Receipt (void)" : "Payment receipt"}
        number={payment.number ?? PAYMENT_MODE_LABELS[payment.mode]}
      />
      {payment.voidedAt && (
        <p className="rounded border border-red-300 px-3 py-2 text-sm text-red-800">
          This payment was voided: {payment.voidReason}
        </p>
      )}
      <p className="text-sm">
        Received from <span className="font-medium">{invoice.residentName}</span> the sum of{" "}
        <span className="font-semibold">{formatPaise(payment.amount)}</span> by{" "}
        {PAYMENT_MODE_LABELS[payment.mode]} on {formatDay(payment.paidAt)}
        {payment.cheque ? (
          <>
            {" "}
            (cheque {payment.reference}, {payment.cheque.bank})
          </>
        ) : (
          payment.reference && <> (reference {payment.reference})</>
        )}
        , towards invoice <span className="font-mono">{invoice.number}</span> for{" "}
        {formatMonth(invoice.periodMonth)}.
      </p>
      {payment.cheque && !payment.voidedAt && (
        <p className="text-sm">
          {payment.cheque.clearedOn
            ? `Cheque cleared on ${formatDay(payment.cheque.clearedOn)}.`
            : "Subject to realisation of the cheque. It is not counted as paid until it clears."}
        </p>
      )}
      <Party invoice={invoice} />
      <div className="flex justify-end">
        <dl className="w-full max-w-xs space-y-1 text-sm">
          <Money label="Invoice amount" value={invoice.amount} />
          <Money label="Total paid to date" value={invoice.paid} />
          <Money label="Balance due" value={invoice.balance} strong total />
        </dl>
      </div>
      {payment.recordedBy && (
        <p className="text-xs text-slate-500">Recorded by {payment.recordedBy}.</p>
      )}
    </article>
  );
}
