"use client";

import { useActionState } from "react";

import { Alert, Button, Input } from "@/components/ui";
import { tError } from "@/features/resident-home/i18n";
import { useT } from "@/features/resident-home/i18n/client";
import { shrinkInputFiles } from "@/lib/images/shrink";
import { paiseToInput } from "@/lib/money";
import { addDays } from "@/lib/days";
import { todayIst } from "@/lib/validation";
import { initialFormState } from "@/lib/validation/result";

import { claimPayment } from "../resident-actions";

/** "I have paid": the amount, the day, the reference and a screenshot. */
export function ClaimForm({ token, owed }: { token: string; owed: number }) {
  const t = useT();
  const [state, action, pending] = useActionState(claimPayment, initialFormState);
  const today = todayIst();
  return (
    <form key={state.id} action={action} noValidate className="space-y-4">
      <input type="hidden" name="token" value={token} />
      {state.formError && <Alert tone="error">{t(state.formError)}</Alert>}
      <Input
        id="amount"
        name="amount"
        label={t("Amount you paid (₹)")}
        inputMode="decimal"
        autoComplete="off"
        required
        defaultValue={state.values?.amount ?? paiseToInput(owed)}
        error={tError(t, state.fieldErrors.amount?.[0])}
      />
      <Input
        id="paid_on"
        name="paid_on"
        type="date"
        label={t("Paid on")}
        min={addDays(today, -30)}
        max={today}
        required
        defaultValue={state.values?.paid_on ?? today}
        error={tError(t, state.fieldErrors.paid_on?.[0])}
      />
      <Input
        id="reference"
        name="reference"
        label={t("UPI reference")}
        inputMode="numeric"
        autoComplete="off"
        required
        defaultValue={state.values?.reference ?? ""}
        hint={t(
          "12 digits. Open the payment in your UPI app: it may be called UTR or UPI transaction ID.",
        )}
        error={tError(t, state.fieldErrors.reference?.[0])}
      />
      <Input
        id="proof"
        name="proof"
        type="file"
        // No `capture`: the screenshot is in the gallery, not in front of the camera.
        accept="image/jpeg,image/png,image/webp"
        label={t("Screenshot (optional)")}
        hint={t("It helps the hostel find your payment.")}
        onChange={(event) => void shrinkInputFiles(event.currentTarget)}
        error={tError(t, state.fieldErrors.proof?.[0])}
      />
      <Button type="submit" className="w-full" loading={pending}>
        {t("I have paid")}
      </Button>
    </form>
  );
}
