"use client";

import { useActionState } from "react";

import { Alert, Button, Input, Select } from "@/components/ui";
import { initialFormState } from "@/lib/validation/result";

import { signInVisitor, signOutVisitor } from "../actions";
import { VISITOR_PURPOSE_LABELS, VISITOR_PURPOSES } from "../options";

export function SignInVisitorForm({
  residents,
}: {
  residents: readonly { id: string; label: string }[];
}) {
  const [state, action, pending] = useActionState(signInVisitor, initialFormState);
  const typed = state.status === "error" ? state.values : undefined;
  return (
    <form key={state.id} action={action} noValidate className="space-y-4">
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      <div className="grid grid-cols-2 gap-4 *:first:col-span-2 *:[&:nth-child(2)]:col-span-2 lg:grid-cols-3 lg:*:first:col-span-1 lg:*:[&:nth-child(2)]:col-span-1">
        <Input
          id="visitor-name"
          name="full_name"
          label="Name"
          required
          maxLength={120}
          defaultValue={typed?.full_name ?? ""}
          error={state.fieldErrors.full_name?.[0]}
        />
        <Input
          id="visitor-phone"
          name="phone"
          label="Mobile"
          type="tel"
          required
          defaultValue={typed?.phone ?? ""}
          error={state.fieldErrors.phone?.[0]}
        />
        <Select
          id="visitor-purpose"
          name="purpose"
          label="Why they came"
          required
          options={VISITOR_PURPOSES.map((value) => ({
            value,
            label: VISITOR_PURPOSE_LABELS[value],
          }))}
          defaultValue={typed?.purpose ?? "family"}
          error={state.fieldErrors.purpose?.[0]}
        />
        <Select
          id="visitor-resident"
          name="resident_id"
          label="Visiting"
          placeholder="Nobody in particular"
          options={residents.map(({ id, label }) => ({ value: id, label }))}
          defaultValue={typed?.resident_id ?? ""}
          error={state.fieldErrors.resident_id?.[0]}
        />
        <Input
          id="visitor-vehicle"
          name="vehicle_number"
          label="Vehicle number"
          maxLength={20}
          hint="Optional."
          defaultValue={typed?.vehicle_number ?? ""}
          error={state.fieldErrors.vehicle_number?.[0]}
        />
        <Input
          id="visitor-note"
          name="note"
          label="Note"
          maxLength={300}
          hint="Optional."
          defaultValue={typed?.note ?? ""}
          error={state.fieldErrors.note?.[0]}
        />
      </div>
      <Button type="submit" loading={pending}>
        Sign in visitor
      </Button>
    </form>
  );
}

export function SignOutVisitorButton({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState(signOutVisitor, initialFormState);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <Button
        type="submit"
        size="sm"
        variant="secondary"
        loading={pending}
        aria-label={`Sign out ${name}`}
      >
        Sign out
      </Button>
      {state.formError && <p className="mt-1 text-xs text-red-700">{state.formError}</p>}
    </form>
  );
}
