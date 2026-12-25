"use client";

import { useActionState } from "react";

import { Alert, Button, buttonClass, Input } from "@/components/ui";
import { initialFormState } from "@/lib/validation/result";

import { importResidents, importRooms } from "../actions";

const ACTIONS = { rooms: importRooms, residents: importResidents };

/** Upload one CSV file. Every mistake is listed, and nothing is saved until there are none. */
export function ImportForm({
  kind,
  template,
}: {
  kind: keyof typeof ACTIONS;
  /** The template file's contents. */
  template: string;
}) {
  const [state, action, pending] = useActionState(ACTIONS[kind], initialFormState);
  const errors = state.fieldErrors.file ?? [];
  return (
    <form key={state.id} action={action} noValidate className="space-y-4">
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
      {errors.length > 1 && (
        <Alert tone="error">
          <p>Nothing was imported. Fix these lines and upload the file again:</p>
          <ul className="mt-2 list-disc pl-5">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </Alert>
      )}
      <Input
        id={`import-${kind}`}
        name="file"
        type="file"
        accept=".csv,text/csv"
        label="CSV file"
        required
        error={errors.length === 1 ? errors[0] : undefined}
      />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={pending}>
          Import {kind}
        </Button>
        <a
          href={`data:text/csv;charset=utf-8,${encodeURIComponent(template)}`}
          download={`${kind}-template.csv`}
          className={buttonClass({ variant: "secondary" })}
        >
          Download template
        </a>
      </div>
    </form>
  );
}
