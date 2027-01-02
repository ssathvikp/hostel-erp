"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";

import { notifyMembers } from "@/features/push/send";
import { requireOwnPhone } from "@/features/resident-accounts/session";
import { isResidentToken } from "@/features/resident-complaints/tokens";
import { ruleFailure } from "@/lib/actions";
import { formatPaise } from "@/lib/money";
import { createAdminClient } from "@/lib/supabase/admin";
import { formFailure, formValues, validateFormData, type FormState } from "@/lib/validation";

import { checkProof, saveProof } from "./proof";
import { claimSchema } from "./schemas";

const LINK_DEAD = "This link no longer works. Ask the hostel office for a new one.";

const RULES: Record<string, string> = {
  resident_link: LINK_DEAD,
  upi_off: "The hostel is not taking UPI here now. Ask the hostel office how to pay.",
  claim_reference_used: "This payment is already recorded. You do not need to send it again.",
  claim_date: "Choose the day you paid, within the last 30 days.",
  claim_limit: "You have sent several payments today. Please tell the hostel office.",
};

/**
 * "I have paid", from the resident's own page. It records what they say, not
 * a payment: that is made only when the hostel confirms it.
 */
export async function claimPayment(_previous: FormState, formData: FormData): Promise<FormState> {
  const values = formValues(formData, ["amount", "paid_on"]);
  const parsed = validateFormData(claimSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const { token, amount, paid_on } = parsed.data;
  if (!isResidentToken(token)) return formFailure(LINK_DEAD, values);
  await requireOwnPhone(token);
  const checked = await checkProof(formData);
  if (!checked.ok) return formFailure(undefined, values, { proof: [checked.error] });

  if (!checked.proof) {
    return formFailure(undefined, values, { proof: ["Add the screenshot of your payment"] });
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("resident_home_claim", {
    p_token: token,
    p_amount: amount,
    p_paid_on: paid_on,
  });
  if (error) {
    if (error.hint === "claim_amount") {
      const left = Number(error.details ?? 0);
      const message =
        left > 0
          ? `Enter an amount from ₹1 to ${formatPaise(left)}, which is what you still owe.`
          : "There is nothing left to pay.";
      return formFailure(undefined, values, { amount: [message] });
    }
    return ruleFailure("claimPayment", error, RULES, values);
  }
  const claim = data as unknown as { id: string; hostel_id: string };
  const saved = await saveProof(admin, token, claim, checked.proof);
  after(() => notifyMembers(claim.hostel_id, "claim"));
  // A redirect, so that refreshing the page does not send it twice.
  redirect(`/home/${token}?view=rent&sent=1${saved ? "" : "&proof=lost"}`);
}
