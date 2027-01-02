"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";

import { Alert, Button } from "@/components/ui";
import { initialFormState } from "@/lib/validation/result";

import { setComplaintFinished } from "../actions";
import { isFinished } from "../options";
import type { ComplaintRow } from "../queries";

/** Complaints, each with the one button that moves it to the other list. */
export function ComplaintCards({ rows }: { rows: readonly ComplaintRow[] }) {
  return (
    <ul className="divide-y divide-slate-200 panel">
      {rows.map((row) => (
        // A new key when it moves, so an old error does not stay with it.
        <ComplaintCard key={`${row.id} ${row.status}`} row={row} />
      ))}
    </ul>
  );
}

function ComplaintCard({ row }: { row: ComplaintRow }) {
  const finished = isFinished(row);
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4">
      <div className="relative min-w-0 flex-1">
        <Link
          href={`/complaints/${row.id}`}
          // The whole text opens it, not only the title.
          className="font-medium break-words text-brand-700 after:absolute after:inset-0 hover:underline"
        >
          {row.title}
        </Link>
        <p className="mt-1 text-sm break-words text-slate-600">
          {[row.where, row.residentName].filter(Boolean).join(", ")}
        </p>
        {!finished && row.workerName && (
          <p className="text-sm text-slate-600">Worker: {row.workerName}</p>
        )}
        {!finished && row.priority === "urgent" && (
          <p className="text-sm font-medium text-red-700">Urgent</p>
        )}
      </div>
      <FinishButton id={row.id} title={row.title} finished={finished} size="sm" />
    </li>
  );
}

/** Finished, or not after all: one tap moves it to the other list. */
export function FinishButton({
  id,
  title,
  finished,
  size = "md",
}: {
  id: string;
  title: string;
  finished: boolean;
  size?: "sm" | "md";
}) {
  const [state, action, pending] = useActionState(setComplaintFinished, initialFormState);
  const router = useRouter();
  // Saving redraws the list, which replaces this button. Still here means that
  // Next.js dropped the new list: it does when the page was already reloading,
  // as after a tap on the open tab.
  useEffect(() => {
    if (state.status === "success") router.refresh();
  }, [state, router]);
  return (
    <>
      <form action={action} className="shrink-0">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="finished" value={finished ? "no" : "yes"} />
        <Button
          type="submit"
          size={size}
          variant={finished ? "secondary" : "primary"}
          loading={pending}
          aria-label={finished ? `Not finished: ${title}` : `Finished: ${title}`}
        >
          {finished ? "Not finished" : "Finished"}
        </Button>
      </form>
      {state.formError && (
        <Alert tone="error" className="w-full">
          {state.formError}
        </Alert>
      )}
    </>
  );
}
