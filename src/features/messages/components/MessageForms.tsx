"use client";

import { useActionState } from "react";

import { Alert, Button, Checkbox, Input } from "@/components/ui";
import { initialFormState } from "@/lib/validation/result";

import { retryMessage, saveMessageSettings } from "../actions";
import type { MessageSettings } from "../queries";

/** Which messages the hostel sends, and how often it reminds (EP-11). */
export function MessageSettingsForm({
  settings,
  canEdit,
}: {
  settings: MessageSettings;
  canEdit: boolean;
}) {
  const [state, action, pending] = useActionState(saveMessageSettings, initialFormState);
  const typed = state.status === "error" ? state.values : undefined;
  const on = (name: keyof MessageSettings) =>
    typed ? typed[name] === "on" : Boolean(settings[name]);
  const number = (name: keyof MessageSettings) => typed?.[name] ?? String(settings[name]);

  return (
    <form key={state.id} action={action} noValidate className="space-y-5">
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      <fieldset disabled={!canEdit} className="space-y-5">
        <legend className="sr-only">Messages to send</legend>
        <Checkbox
          id="fee_reminders"
          label="Fee reminders to residents"
          hint="One SMS before each due date, then repeated reminders of the total while anything is overdue."
          defaultChecked={on("fee_reminders")}
        />
        <div className="grid gap-4 sm:grid-cols-3 sm:pl-6">
          <Input
            id="remind_days_before"
            type="number"
            min={0}
            max={10}
            label="Days before due date"
            required
            defaultValue={number("remind_days_before")}
            error={state.fieldErrors.remind_days_before?.[0]}
          />
          <Input
            id="overdue_every_days"
            type="number"
            min={1}
            max={30}
            label="Repeat every (days)"
            required
            defaultValue={number("overdue_every_days")}
            error={state.fieldErrors.overdue_every_days?.[0]}
          />
          <Input
            id="overdue_max"
            type="number"
            min={1}
            max={10}
            label="Most overdue reminders"
            required
            defaultValue={number("overdue_max")}
            error={state.fieldErrors.overdue_max?.[0]}
          />
        </div>
        <Checkbox
          id="receipts"
          label="Payment receipts to residents"
          hint="An SMS with the receipt number and balance. A cheque's receipt goes out when it clears."
          defaultChecked={on("receipts")}
        />
        <Checkbox
          id="stay_messages"
          label="Bed changes to residents"
          hint="When a resident gets, changes or leaves a bed."
          defaultChecked={on("stay_messages")}
        />
        <Checkbox
          id="owner_stay_emails"
          label="Email me when staff give, change or empty a bed"
          defaultChecked={on("owner_stay_emails")}
        />
        <Checkbox
          id="escalation_alerts"
          label="Alerts for overdue complaints"
          hint="An SMS to the assigned worker when a target is missed, and an email to you if it is still open an hour later."
          defaultChecked={on("escalation_alerts")}
        />
      </fieldset>
      {canEdit && (
        <Button type="submit" loading={pending}>
          Save
        </Button>
      )}
    </form>
  );
}

export function RetryMessageButton({ id, label }: { id: string; label: string }) {
  const [state, action, pending] = useActionState(retryMessage, initialFormState);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <Button
        type="submit"
        size="sm"
        variant="secondary"
        loading={pending}
        aria-label={`Send again: ${label}`}
      >
        Send again
      </Button>
      {state.formError && <p className="mt-1 text-xs text-red-700">{state.formError}</p>}
    </form>
  );
}
