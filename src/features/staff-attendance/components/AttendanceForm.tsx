"use client";

import { startTransition, useActionState, useRef } from "react";

import { Alert, Button } from "@/components/ui";
import { fieldBase, fieldBorder } from "@/components/ui/styles";
import { STAFF_JOB_LABELS } from "@/features/staff/options";
import { cn } from "@/lib/cn";
import { initialFormState } from "@/lib/validation/result";

import { markStaff } from "../actions";
import { ATTENDANCE_LABELS, ATTENDANCE_STATUSES } from "../options";
import type { AttendanceRow } from "../queries";

const time = new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" });

/**
 * Who came to work on one day. Nobody starts as present: a save by mistake
 * would change what someone is paid.
 */
export function AttendanceForm({ day, rows }: { day: string; rows: readonly AttendanceRow[] }) {
  const [state, action, pending] = useActionState(markStaff, initialFormState);
  const form = useRef<HTMLFormElement>(null);

  const markTheRest = () => {
    for (const group of form.current?.querySelectorAll("fieldset") ?? []) {
      if (group.querySelector("input[type=radio]:checked")) continue;
      const present = group.querySelector<HTMLInputElement>('input[value="present"]');
      if (present) present.checked = true;
    }
  };

  return (
    <form
      ref={form}
      // Not `action`: React would empty the choices after every save.
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-4"
    >
      <input type="hidden" name="day" value={day} />
      <Button variant="secondary" className="w-full md:w-auto" onClick={markTheRest}>
        Mark everyone else present
      </Button>
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white px-4">
        {rows.map((row) => (
          <li key={row.id} className="space-y-2 py-3">
            <fieldset className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
              <legend className="float-left text-sm">
                <span className="font-medium text-slate-900">{row.name}</span>{" "}
                <span className="text-slate-600">{STAFF_JOB_LABELS[row.job]}</span>
              </legend>
              <div className="grid w-full grid-cols-3 gap-2 md:flex md:w-auto">
                {ATTENDANCE_STATUSES.map((status) => (
                  <label
                    key={status}
                    className="flex min-h-11 items-center justify-center gap-1.5 rounded-md border border-slate-200 px-2 text-sm text-slate-700 has-checked:border-brand-600 has-checked:bg-brand-50 md:min-h-9"
                  >
                    <input
                      type="radio"
                      name={`mark-${row.id}`}
                      value={status}
                      defaultChecked={row.status === status}
                      className="size-4 accent-brand-600"
                    />
                    {ATTENDANCE_LABELS[status]}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-wrap items-start justify-between gap-x-4 text-sm">
              <details open={Boolean(row.note)} className="min-w-0 grow">
                <summary className="flex min-h-11 w-fit cursor-pointer items-center text-brand-700 md:min-h-0">
                  {row.note ? "Note" : "Add a note"}
                </summary>
                <input
                  name={`note-${row.id}`}
                  aria-label={`Note for ${row.name}`}
                  maxLength={200}
                  defaultValue={row.note ?? ""}
                  className={cn(fieldBase, fieldBorder(false), "mt-1")}
                />
              </details>
              {row.markedBy && row.markedAt && (
                <p className="py-3 text-xs text-slate-600 md:py-0.5">
                  Marked by {row.markedBy}, {time.format(new Date(row.markedAt))}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
      {/* Beside the button: on a phone the top of the list is out of sight. */}
      <div className="space-y-2 max-md:sticky max-md:bottom-[calc(4rem+env(safe-area-inset-bottom))]">
        {state.formError && <Alert tone="error">{state.formError}</Alert>}
        {state.status === "success" && <Alert tone="success">{state.message}</Alert>}
        <Button type="submit" loading={pending} className="max-md:w-full max-md:shadow-lg">
          Save attendance
        </Button>
      </div>
    </form>
  );
}
