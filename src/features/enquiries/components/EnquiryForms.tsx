"use client";

import { useActionState } from "react";

import { Alert, Button, Input, Select, Textarea } from "@/components/ui";
import { SHARING_TYPE_OPTIONS } from "@/features/rooms/options";
import { addDays } from "@/lib/days";
import { todayIst } from "@/lib/validation";
import { initialFormState } from "@/lib/validation/result";

import { addEnquiry, closeEnquiry, setFollowUp } from "../actions";

export function AddEnquiryForm({
  start,
}: {
  /** What the gate register already knows about them. */
  start?: { full_name: string; phone: string; note: string | null };
}) {
  const [state, action, pending] = useActionState(addEnquiry, initialFormState);
  const today = todayIst();
  const value = (name: "full_name" | "phone" | "note") =>
    state.status === "success" ? "" : (state.values?.[name] ?? start?.[name] ?? "");
  const typed = state.status === "error" ? state.values : undefined;
  return (
    <form key={state.id} action={action} noValidate className="space-y-4">
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
        <Input
          id="enquiry-name"
          name="full_name"
          label="Name"
          required
          maxLength={120}
          autoComplete="off"
          defaultValue={value("full_name")}
          error={state.fieldErrors.full_name?.[0]}
        />
        <Input
          id="enquiry-phone"
          name="phone"
          label="Mobile"
          type="tel"
          inputMode="numeric"
          required
          autoComplete="off"
          defaultValue={value("phone")}
          error={state.fieldErrors.phone?.[0]}
        />
        <Select
          id="enquiry-sharing"
          name="sharing_type"
          label="Room they want"
          placeholder="Any room"
          options={SHARING_TYPE_OPTIONS}
          defaultValue={typed?.sharing_type ?? ""}
          error={state.fieldErrors.sharing_type?.[0]}
        />
        <Input
          id="enquiry-move-in"
          name="move_in_on"
          label="Wants to move in on"
          type="date"
          min={today}
          max={addDays(today, 365)}
          hint="Optional."
          defaultValue={typed?.move_in_on ?? ""}
          error={state.fieldErrors.move_in_on?.[0]}
        />
        <Input
          id="enquiry-follow-up"
          name="follow_up_on"
          label="Call them on"
          type="date"
          required
          min={today}
          max={addDays(today, 365)}
          hint="The dashboard reminds you that day."
          defaultValue={typed?.follow_up_on ?? addDays(today, 1)}
          error={state.fieldErrors.follow_up_on?.[0]}
        />
        <Textarea
          id="enquiry-note"
          name="note"
          label="Note"
          rows={2}
          maxLength={500}
          hint="Optional. For example, the rent you told them."
          defaultValue={value("note")}
          error={state.fieldErrors.note?.[0]}
        />
      </div>
      <Button type="submit" loading={pending}>
        Add to the list
      </Button>
    </form>
  );
}

export function FollowUpForm({
  id,
  name,
  followUpOn,
}: {
  id: string;
  name: string;
  followUpOn: string;
}) {
  const [state, action, pending] = useActionState(setFollowUp, initialFormState);
  const today = todayIst();
  return (
    <form
      key={`${followUpOn}:${state.id}`}
      action={action}
      noValidate
      className="flex flex-wrap items-end gap-2"
    >
      <input type="hidden" name="id" value={id} />
      <Input
        id={`follow-up-${id}`}
        name="follow_up_on"
        type="date"
        label={`Call ${name} again on`}
        required
        min={today}
        max={addDays(today, 365)}
        defaultValue={
          state.values?.follow_up_on ?? (followUpOn > today ? followUpOn : addDays(today, 1))
        }
        error={state.fieldErrors.follow_up_on?.[0]}
      />
      <Button type="submit" variant="secondary" loading={pending}>
        Save the day
      </Button>
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
    </form>
  );
}

const CLOSE_LABELS = { joined: "Moved in", lost: "Not coming", open: "Put back on the list" };

export function CloseEnquiryButton({
  id,
  name,
  outcome,
}: {
  id: string;
  name: string;
  outcome: keyof typeof CLOSE_LABELS;
}) {
  const [state, action, pending] = useActionState(closeEnquiry, initialFormState);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="outcome" value={outcome} />
      <Button
        type="submit"
        size="sm"
        variant="secondary"
        loading={pending}
        aria-label={`${CLOSE_LABELS[outcome]}: ${name}`}
      >
        {CLOSE_LABELS[outcome]}
      </Button>
      {state.formError && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {state.formError}
        </p>
      )}
    </form>
  );
}
