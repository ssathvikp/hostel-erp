import Link from "next/link";

import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui";
import { formatPaise } from "@/lib/money";

import { PAYMENT_MODE_LABELS } from "../options";
import type { MoneyEntry, ResidentMoney } from "../queries";

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });

const ENTRY_LABELS: Record<string, string> = {
  "credit:received": "Credit received",
  "credit:adjustment": "Credit given",
  "credit:applied": "Credit used on an invoice",
  "credit:refund": "Credit paid back",
  "deposit:due": "Deposit asked for",
  "deposit:received": "Deposit received",
  "deposit:deduction": "Kept from deposit",
  "deposit:applied": "Deposit used on an invoice",
  "deposit:refund": "Deposit paid back",
};

function entryDetail(entry: MoneyEntry): string {
  const parts = [
    entry.number,
    entry.mode ? PAYMENT_MODE_LABELS[entry.mode as keyof typeof PAYMENT_MODE_LABELS] : null,
    entry.reference,
    entry.note,
  ].filter(Boolean);
  return parts.join(" · ") || "—";
}

function Figure({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div>
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className="mt-1 text-xl font-semibold text-slate-900 tabular-nums">
        {formatPaise(value)}
      </dd>
      {note && <dd className="text-xs text-slate-500">{note}</dd>}
    </div>
  );
}

/** What is held for a resident, and every movement. Settling it is a separate form. */
export function ResidentMoneyPanel({ money }: { money: ResidentMoney }) {
  const { credit, deposit, entries } = money;
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <Figure label="Credit" value={credit} note="Used on the next invoices." />
        <Figure
          label="Deposit held"
          value={deposit.held}
          note={
            deposit.outstanding > 0
              ? `${formatPaise(deposit.outstanding)} still to receive`
              : undefined
          }
        />
        <Figure label="Kept from deposit" value={deposit.deducted} />
      </dl>

      {entries.length > 0 && (
        <Table caption="Credit and deposit movements">
          <THead>
            <tr>
              <Th>Date</Th>
              <Th>What</Th>
              <Th className="text-right">Amount</Th>
              <Th>Details</Th>
            </tr>
          </THead>
          <TBody>
            {entries.map((entry) => (
              <Tr key={`${entry.ledger}-${entry.id}`}>
                <Td label="Date">{day.format(new Date(entry.date))}</Td>
                <Td phone="title">
                  {entry.invoiceId ? (
                    <Link
                      href={`/fees/${entry.invoiceId}`}
                      className="font-medium text-brand-700 hover:underline"
                    >
                      {ENTRY_LABELS[`${entry.ledger}:${entry.kind}`]}
                    </Link>
                  ) : (
                    ENTRY_LABELS[`${entry.ledger}:${entry.kind}`]
                  )}
                </Td>
                <Td label="Amount" className="text-right tabular-nums">
                  {formatPaise(entry.amount)}
                </Td>
                <Td label="Details" className="whitespace-normal text-slate-600">
                  {entryDetail(entry)}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
