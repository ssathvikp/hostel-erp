"use client";

import { useActionState } from "react";

import { Alert, Button, Checkbox, Input, Select } from "@/components/ui";
import { todayIst } from "@/lib/validation";
import { initialFormState } from "@/lib/validation/result";

import { applyLateFeesNow, endDiscount, saveLateFeeRule } from "../actions";

/** Ends a discount after a chosen month. */
export function EndDiscountForm({
  discountId,
  residentId,
  label,
}: {
  discountId: string;
  residentId: string;
  label: string;
}) {
  const [state, action, pending] = useActionState(endDiscount, initialFormState);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={discountId} />
      <input type="hidden" name="resident_id" value={residentId} />
      <Input
        id={`end-${discountId}`}
        name="to_month"
        type="month"
        label={`Last month for ${label}`}
        defaultValue={todayIst().slice(0, 7)}
        className="w-40"
      />
      <Button type="submit" variant="secondary" size="sm" loading={pending}>
        End discount
      </Button>
      {state.formError && <span className="text-xs text-red-700">{state.formError}</span>}
    </form>
  );
}

/** The hostel's late fee rule (E13-T6). */
export function LateFeeRuleForm({
  rule,
}: {
  rule: { graceDays: number; kind: string; amount: string; cap: string; active: boolean } | null;
}) {
  const [state, action, pending] = useActionState(saveLateFeeRule, initialFormState);
  const value = (name: "grace_days" | "kind" | "amount" | "cap") =>
    state.values?.[name] ??
    (rule
      ? {
          grace_days: String(rule.graceDays),
          kind: rule.kind,
          amount: rule.amount,
          cap: rule.cap,
        }[name]
      : undefined);
  return (
    <form key={state.id} action={action} noValidate className="space-y-4">
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          id="late-grace"
          name="grace_days"
          type="number"
          label="Grace days"
          min={0}
          max={60}
          defaultValue={value("grace_days") ?? "3"}
          hint="Days after the due date before a fee."
          required
          error={state.fieldErrors.grace_days?.[0]}
        />
        <Select
          id="late-kind"
          name="kind"
          label="Fee"
          options={[
            { value: "fixed", label: "A fixed amount" },
            { value: "per_day", label: "An amount per day" },
          ]}
          defaultValue={value("kind") ?? "fixed"}
          required
          error={state.fieldErrors.kind?.[0]}
        />
        <Input
          id="late-amount"
          name="amount"
          label="Amount (₹)"
          inputMode="decimal"
          defaultValue={value("amount") ?? ""}
          required
          error={state.fieldErrors.amount?.[0]}
        />
        <Input
          id="late-cap"
          name="cap"
          label="Most it can reach (₹)"
          inputMode="decimal"
          defaultValue={value("cap") ?? ""}
          hint="Per-day fees only."
          error={state.fieldErrors.cap?.[0]}
        />
      </div>
      <Checkbox
        id="late-active"
        name="active"
        label="Apply late fees"
        hint="Checked every night. A late fee is added to the resident's next invoice."
        defaultChecked={state.values ? state.values.active === "on" : (rule?.active ?? true)}
      />
      <Button type="submit" loading={pending}>
        Save late fee rule
      </Button>
    </form>
  );
}

/** Runs the late fee rule now instead of waiting for tonight. */
export function ApplyLateFeesButton() {
  const [state, action, pending] = useActionState(applyLateFeesNow, initialFormState);
  return (
    <form action={action} className="inline-flex flex-wrap items-center gap-2">
      <Button type="submit" variant="secondary" loading={pending}>
        Apply late fees now
      </Button>
      {state.formError && <span className="text-sm text-red-700">{state.formError}</span>}
      {state.status === "success" && (
        <span role="status" className="text-sm text-slate-600">
          {state.message}
        </span>
      )}
    </form>
  );
}
