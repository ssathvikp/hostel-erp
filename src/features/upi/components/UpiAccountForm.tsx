"use client";

import { useActionState } from "react";

import { Alert, Button, Checkbox, Input } from "@/components/ui";
import { initialFormState } from "@/lib/validation/result";

import { saveUpiAccount } from "../actions";

/** The owner's UPI ID, which residents see on their own page. */
export function UpiAccountForm({
  account,
}: {
  account: { vpa: string; payeeName: string; enabled: boolean } | null;
}) {
  const [state, action, pending] = useActionState(saveUpiAccount, initialFormState);
  const values = state.values;
  return (
    <form key={state.id} action={action} noValidate className="max-w-md space-y-4">
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      <Input
        id="upi-vpa"
        name="vpa"
        label="UPI ID"
        required
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        defaultValue={values?.vpa ?? account?.vpa ?? ""}
        hint="For example sunrisepg@okaxis. Use a business UPI ID if you have one: some apps refuse a pre-filled payment to a personal ID."
        error={state.fieldErrors.vpa?.[0]}
      />
      <Input
        id="upi-name"
        name="payee_name"
        label="Name shown in UPI apps"
        required
        maxLength={60}
        defaultValue={values?.payee_name ?? account?.payeeName ?? ""}
        hint="Exactly as your bank has it. Residents check it before they pay."
        error={state.fieldErrors.payee_name?.[0]}
      />
      <Checkbox
        id="upi-enabled"
        name="enabled"
        label="Residents can pay by UPI from their own page"
        defaultChecked={values ? values.enabled === "on" : (account?.enabled ?? true)}
      />
      <Button type="submit" loading={pending}>
        Save UPI ID
      </Button>
    </form>
  );
}
