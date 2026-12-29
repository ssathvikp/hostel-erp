import type { PaymentMode } from "@/types";

/** What `resident_home_receipts` returns. Amounts in paise. */
export interface HomePayment {
  id: string;
  number: string | null;
  amount: number;
  paid_at: string;
  mode: PaymentMode;
  reference: string | null;
  invoice_number: string;
  kind: "monthly" | "charges";
  period_month: string;
}

/** The first calendar year of the Indian financial year (April to March) a date is in. */
export function financialYear(date: string): number {
  const [year, month] = date.split("-").map(Number);
  return month >= 4 ? year : year - 1;
}

export interface PaymentYear {
  start: number;
  /** "2026-27" */
  label: string;
  payments: HomePayment[];
  total: number;
}

/** Payments by financial year, newest year first; inside a year, oldest first. */
export function paymentYears(payments: readonly HomePayment[]): PaymentYear[] {
  const years = new Map<number, HomePayment[]>();
  for (const payment of payments) {
    const start = financialYear(payment.paid_at);
    years.set(start, [...(years.get(start) ?? []), payment]);
  }
  return [...years]
    .toSorted(([a], [b]) => b - a)
    .map(([start, rows]) => ({
      start,
      label: `${start}-${String((start + 1) % 100).padStart(2, "0")}`,
      payments: rows,
      total: rows.reduce((sum, row) => sum + row.amount, 0),
    }));
}
