"use client";

import Link from "next/link";
import { useActionState } from "react";

import { Button } from "@/components/ui";
import { todayIst } from "@/lib/validation";
import { initialFormState } from "@/lib/validation/result";

import { cancelLeaving, confirmLeaving } from "../actions";
import type { LeavingNotice } from "../queries";

const day = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" });
const formatDay = (value: string) => day.format(new Date(value));

/** Agrees to the day the resident gave. Shows nothing once it is confirmed. */
function ConfirmLeaving({ notice }: { notice: LeavingNotice }) {
  const [state, action, pending] = useActionState(confirmLeaving, initialFormState);
  if (notice.confirmed) return null;
  return (
    <form action={action}>
      <input type="hidden" name="notice_id" value={notice.id} />
      <Button
        type="submit"
        size="sm"
        loading={pending}
        aria-label={`Confirm that ${notice.residentName} leaves on ${formatDay(notice.leaveOn)}`}
      >
        Confirm the day
      </Button>
      {state.formError && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {state.formError}
        </p>
      )}
    </form>
  );
}

/** They changed their mind. Once a day is confirmed, only the office can undo it. */
function StayingAfterAll({ notice }: { notice: LeavingNotice }) {
  const [state, action, pending] = useActionState(cancelLeaving, initialFormState);
  return (
    <form action={action}>
      <input type="hidden" name="resident_id" value={notice.residentId} />
      <Button
        type="submit"
        size="sm"
        variant="secondary"
        loading={pending}
        aria-label={`${notice.residentName} is staying`}
      >
        They are staying
      </Button>
      {state.formError && (
        <p role="alert" className="mt-1 text-sm text-red-700">
          {state.formError}
        </p>
      )}
    </form>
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
            <p
              className={notice.leaveOn <= today ? "font-medium text-slate-900" : "text-slate-600"}
            >
              {notice.leaveOn < today
                ? `Was leaving on ${formatDay(notice.leaveOn)}. Vacate the bed if they have gone.`
                : notice.leaveOn === today
                  ? "Leaving today"
                  : `Leaving on ${formatDay(notice.leaveOn)}`}
            </p>
            {notice.note && (
              <p className="break-words whitespace-pre-line text-slate-600">“{notice.note}”</p>
            )}
          </div>
          <div className="flex flex-wrap items-start gap-2">
            <ConfirmLeaving notice={notice} />
            <StayingAfterAll notice={notice} />
          </div>
        </li>
      ))}
    </ul>
  );
}
