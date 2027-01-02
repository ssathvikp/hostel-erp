import type { BadgeTone, SelectOption } from "@/components/ui";
import {
  FEE_HEAD_BILLINGS,
  FEE_HEAD_PRICINGS,
  INVOICE_PAYMENT_MODES,
  type FeeHeadBilling,
  type FeeHeadPricing,
  PAYMENT_MODES,
  type PaymentMode,
} from "@/types";

/** All anyone needs to know about a bill: paid, pending, or pending with part of it paid. */
export type PaymentStatusKey = "paid" | "pending" | "partial" | "void";

export function paymentStatus(invoice: {
  status: string;
  paid: number;
  balance: number;
}): PaymentStatusKey {
  if (invoice.status === "void") return "void";
  if (invoice.balance <= 0) return "paid";
  return invoice.paid > 0 ? "partial" : "pending";
}

export const PAYMENT_STATUS_LABELS: Record<PaymentStatusKey, string> = {
  paid: "Paid",
  pending: "Pending",
  partial: "Partial pending",
  void: "Void",
};

export const PAYMENT_STATUS_TONES: Record<PaymentStatusKey, BadgeTone> = {
  paid: "paid",
  pending: "danger",
  partial: "danger",
  void: "neutral",
};

export const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  cash: "Cash",
  upi: "UPI",
  bank_transfer: "Bank transfer",
  card: "Card",
  cheque: "Cheque",
  credit: "From credit",
  deposit: "From deposit",
  online: "Online (gateway)",
};

export const PAYMENT_MODE_OPTIONS: readonly SelectOption[] = PAYMENT_MODES.map((mode) => ({
  value: mode,
  label: PAYMENT_MODE_LABELS[mode],
}));

export const INVOICE_PAYMENT_MODE_OPTIONS: readonly SelectOption[] = INVOICE_PAYMENT_MODES.map(
  (mode) => ({ value: mode, label: PAYMENT_MODE_LABELS[mode] }),
);

export const FEE_HEAD_BILLING_LABELS: Record<FeeHeadBilling, string> = {
  monthly: "Every month",
  one_time: "Once, when charged",
};

export const FEE_HEAD_PRICING_LABELS: Record<FeeHeadPricing, string> = {
  flat: "Same for every resident",
  per_sharing: "By sharing type",
};

export const FEE_HEAD_BILLING_OPTIONS: readonly SelectOption[] = FEE_HEAD_BILLINGS.map(
  (billing) => ({ value: billing, label: FEE_HEAD_BILLING_LABELS[billing] }),
);

export const FEE_HEAD_PRICING_OPTIONS: readonly SelectOption[] = FEE_HEAD_PRICINGS.map(
  (pricing) => ({ value: pricing, label: FEE_HEAD_PRICING_LABELS[pricing] }),
);

/**
 * Where one resident stands, over all their bills. "none" is never billed, or
 * nothing owed but this month's bill still to come.
 */
export type ResidentFeeStatus = "paid" | "partial" | "due" | "none";

export const RESIDENT_FEE_STATUS_LABELS: Record<ResidentFeeStatus, string> = {
  paid: "Paid",
  partial: "Partial",
  due: "Fees Due",
  none: "No bill yet",
};

export const RESIDENT_FEE_STATUS_TONES: Record<ResidentFeeStatus, BadgeTone> = {
  paid: "paid",
  partial: "danger",
  due: "danger",
  none: "neutral",
};

/**
 * Partial is money in on a bill that still has something left. `unbilled` is
 * the database's answer to whether this month still has to be billed
 * (`getUnbilledResidentIds`): until it is, nobody is called paid.
 */
export function residentFeeStatus(
  invoices: readonly { status: string; paid: number; balance: number }[],
  unbilled: boolean,
): ResidentFeeStatus {
  const issued = invoices.filter((invoice) => invoice.status !== "void");
  if (issued.length === 0) return "none";
  const open = issued.filter((invoice) => invoice.balance > 0);
  if (open.length === 0) return unbilled ? "none" : "paid";
  return open.some((invoice) => invoice.paid > 0) ? "partial" : "due";
}
