"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { actionContext, ruleFailure } from "@/lib/actions";
import { formatPaise } from "@/lib/money";
import { notifyClaimDecided } from "@/features/push/send";
import { deliverOutboxQuietly } from "@/lib/outbox/deliver";
import {
  formFailure,
  formSuccess,
  formValues,
  validateFormData,
  type FormState,
} from "@/lib/validation";

import { confirmClaimSchema, rejectClaimSchema, upiAccountSchema } from "./schemas";

const RULES: Record<string, string> = {
  account_read_only: "This account is read-only until its subscription is paid.",
  claim_decided: "Someone has already decided this payment. Refresh the page.",
  claim_reference: "The UPI reference is 12 digits.",
  claim_reference_used: "A payment with this UPI reference is already recorded.",
  claim_reason: "Say why.",
  payment_future: "The payment date cannot be in the future.",
  payment_amount: "Enter an amount.",
};

function revalidateMoney() {
  revalidatePath("/fees", "layout");
  revalidatePath("/residents", "layout");
  revalidatePath("/dashboard");
  // A receipt or a warning email may be waiting to leave.
  after(deliverOutboxQuietly);
}

export async function saveUpiAccount(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = {
    ...formValues(formData, ["vpa", "payee_name"]),
    enabled: formData.get("enabled") === "on" ? "on" : "",
  };
  const context = await actionContext(["owner"], values);
  if (!context.ok) return context.state;
  const parsed = validateFormData(upiAccountSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const { vpa, payee_name, enabled } = parsed.data;
  const { error } = await context.supabase.rpc("set_upi_account", {
    p_hostel_id: context.hostel.id,
    p_vpa: vpa,
    p_payee_name: payee_name,
    p_enabled: enabled === "on",
  });
  if (error) return ruleFailure("saveUpiAccount", error, RULES, values);
  revalidatePath("/settings/payments");
  after(deliverOutboxQuietly);
  return formSuccess(
    enabled === "on"
      ? "Saved. Residents see it on their page now."
      : "Saved. Residents cannot pay by UPI from their page.",
  );
}

/** The money is in the bank: makes the payment and its receipt. */
export async function confirmClaim(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["amount", "paid_on", "reference"]);
  const context = await actionContext(["owner", "staff"], values);
  if (!context.ok) return context.state;
  const parsed = validateFormData(confirmClaimSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const { data, error } = await context.supabase.rpc("confirm_upi_claim", {
    p_claim_id: parsed.data.id,
    p_amount: parsed.data.amount,
    p_paid_on: parsed.data.paid_on,
    p_reference: parsed.data.reference,
  });
  if (error) return ruleFailure("confirmClaim", error, RULES, values);
  const { id } = parsed.data;
  after(() => notifyClaimDecided(id, "payment_confirmed"));
  revalidateMoney();
  const { extra } = data as unknown as { extra: number };
  return formSuccess(
    `${formatPaise(parsed.data.amount)} recorded.` +
      (extra > 0 ? ` ${formatPaise(extra)} went to other open invoices or is kept as credit.` : ""),
  );
}

export async function rejectClaim(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["reason"]);
  const context = await actionContext(["owner", "staff"], values);
  if (!context.ok) return context.state;
  const parsed = validateFormData(rejectClaimSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const { error } = await context.supabase.rpc("reject_upi_claim", {
    p_claim_id: parsed.data.id,
    p_reason: parsed.data.reason,
  });
  if (error) return ruleFailure("rejectClaim", error, RULES, values);
  const { id } = parsed.data;
  after(() => notifyClaimDecided(id, "payment_rejected"));
  revalidateMoney();
  return formSuccess("Marked not received. The resident can see the reason.");
}
