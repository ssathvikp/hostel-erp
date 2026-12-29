"use client";

import Link from "next/link";
import { useActionState } from "react";

import { Alert, Button, Input } from "@/components/ui";
import { addDays } from "@/lib/days";
import { todayIst } from "@/lib/validation";
import { initialFormState } from "@/lib/validation/result";

import { cancelLeaving, setLeaving } from "../actions";
import type { LeavingNotice } from "../queries";

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const formatDay = (value: string) => day.format(new Date(value));

/** Agrees to the day the resident gave. Shows nothing once it is confirmed. */
export function ConfirmLeaving({ notice }: { notice: LeavingNotice }) {
  const [state, action, pending] = useActionState(setLeaving, initialFormState);
  if (notice.confirmed) return null;
  return (
    <form action={action}>
      <input type="hidden" name="resident_id" value={notice.residentId} />
      <input type="hidden" name="leave_on" value={notice.leaveOn} />
      <Button
        type="submit"
        size="sm"
        loading={pending}
        aria-label={`Confirm that ${notice.residentName} leaves on ${formatDay(notice.leaveOn)}`}
      >
        Confirm the day
      </Button>
      {(state.formError ?? state.fieldErrors.leave_on?.[0]) && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {state.formError ?? state.fieldErrors.leave_on?.[0]}
        </p>
      )}
    </form>
  );
}

/** On a resident's record: when they leave, and setting or changing the day. */
export function LeavingPanel({
  resident,
  notice,
}: {
  resident: { id: string; name: string };
  notice: LeavingNotice | undefined;
}) {
  const [state, action, pending] = useActionState(setLeaving, initialFormState);
  const [cancelled, cancel, cancelling] = useActionState(cancelLeaving, initialFormState);
  const today = todayIst();
  return (
    <div className="space-y-3">
      {notice && (
        <div className="space-y-3 border-l-[3px] border-amber-400 pl-3 text-sm text-slate-800">
          <p>
            {notice.confirmed
              ? `Leaving on ${formatDay(notice.leaveOn)}. Vacate the bed that day.`
              : `${resident.name} says they are leaving on ${formatDay(notice.leaveOn)}. Confirm it to put them on notice.`}
          </p>
          {notice.note && (
            <p className="break-words whitespace-pre-line text-slate-600">“{notice.note}”</p>
          )}
          <div className="flex flex-wrap gap-2">
            <ConfirmLeaving notice={notice} />
            <form action={cancel}>
              <input type="hidden" name="resident_id" value={resident.id} />
              <Button type="submit" size="sm" variant="secondary" loading={cancelling}>
                They are staying
              </Button>
            </form>
          </div>
        </div>
      )}
      {cancelled.formError && <Alert tone="error">{cancelled.formError}</Alert>}
      <form
        key={`${notice?.id}:${state.id}`}
        action={action}
        noValidate
        className="flex flex-wrap items-end gap-2"
      >
        <input type="hidden" name="resident_id" value={resident.id} />
        <Input
          id="leave_on"
          name="leave_on"
          type="date"
          label={notice ? "Change the day" : "Day they move out"}
          min={today}
          max={addDays(today, 365)}
          required
          defaultValue={state.values?.leave_on ?? notice?.leaveOn ?? ""}
          error={state.fieldErrors.leave_on?.[0]}
        />
        <Button type="submit" variant="secondary" loading={pending}>
          {notice ? "Save the day" : "Record leaving day"}
        </Button>
      </form>
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
    </div>
  );
}

/** Beds about to open, for the occupancy page. */
export function LeavingList({
  notices,
  beds,
}: {
  notices: readonly LeavingNotice[];
  /** Bed label by resident id. */
  beds: Readonly<Record<string, string>>;
}) {
  const today = todayIst();
  return (
    <ul className="panel divide-y divide-slate-100">
      {notices.map((notice) => (
        <li key={notice.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0 text-sm">
            <p className="font-medium text-slate-900">
              {beds[notice.residentId] && `Bed ${beds[notice.residentId]}, `}
              <Link
                href={`/residents/${notice.residentId}`}
                className="text-brand-700 hover:underline"
              >
                {notice.residentName}
              </Link>
            </p>
            <p className={notice.leaveOn <= today ? "text-red-700" : "text-slate-600"}>
              {notice.leaveOn < today
                ? `Was leaving on ${formatDay(notice.leaveOn)}. Vacate the bed if they have gone.`
                : notice.leaveOn === today
                  ? "Leaving today"
                  : `Leaving on ${formatDay(notice.leaveOn)}`}
            </p>
          </div>
          <ConfirmLeaving notice={notice} />
        </li>
      ))}
    </ul>
  );
}
