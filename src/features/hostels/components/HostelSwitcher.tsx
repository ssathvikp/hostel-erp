"use client";

import Link from "next/link";
import { useRef } from "react";

import { focusRing } from "@/components/ui";
import { cn } from "@/lib/cn";

import { switchHostel } from "../actions";

export interface SwitcherHostel {
  id: string;
  name: string;
}

/**
 * Shows the hostel the user is working in and, for multi-hostel owners, lets
 * them switch (E3-T7). Owners also get the entry point to add or finish a
 * hostel.
 */
export function HostelSwitcher({
  idPrefix,
  hostels,
  activeId,
  draftName,
  canAddHostel,
  painted = false,
}: {
  /** The shell renders this twice (sidebar and drawer); ids must stay unique. */
  idPrefix: string;
  hostels: readonly SwitcherHostel[];
  activeId: string | null;
  draftName: string | null;
  canAddHostel: boolean;
  /** On the dark sidebar rather than a white sheet. */
  painted?: boolean;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const selectId = `${idPrefix}-hostel-switcher`;
  const active = hostels.find((hostel) => hostel.id === activeId);

  return (
    <div className={cn("space-y-1", painted && "px-3")}>
      <p className={cn("text-[0.8125rem]", painted ? "px-3 text-brand-300" : "text-slate-500")}>
        Hostel
      </p>

      {hostels.length > 1 ? (
        <form ref={formRef} action={switchHostel}>
          <label htmlFor={selectId} className="sr-only">
            Switch hostel
          </label>
          <select
            id={selectId}
            name="hostel_id"
            defaultValue={activeId ?? undefined}
            onChange={() => formRef.current?.requestSubmit()}
            className={cn(
              "select-arrow block min-h-11 w-full truncate rounded-md border border-slate-300 bg-white py-1.5 pr-9 pl-3 text-sm font-medium text-slate-900 max-lg:text-base lg:min-h-9",
              focusRing,
            )}
          >
            {hostels.map((hostel) => (
              <option key={hostel.id} value={hostel.id}>
                {hostel.name}
              </option>
            ))}
          </select>
          <noscript>
            <button type="submit" className="mt-2 text-sm font-medium text-brand-700">
              Switch
            </button>
          </noscript>
        </form>
      ) : (
        <p
          className={cn(
            "truncate text-sm font-medium",
            painted ? "px-3 text-white" : "text-slate-900",
          )}
        >
          {active?.name ?? "No hostel yet"}
        </p>
      )}

      {canAddHostel && (
        <Link
          href="/onboarding"
          className={cn(
            "flex min-h-11 items-center rounded-md py-1 text-sm font-medium hover:underline lg:min-h-0",
            painted ? "px-3 text-brand-100" : "text-brand-700",
            painted ? "focus-visible:outline-2 focus-visible:outline-white" : focusRing,
          )}
        >
          {draftName
            ? `Finish setting up ${draftName}`
            : hostels.length === 0
              ? "Set up your hostel"
              : "Add another hostel"}
        </Link>
      )}
    </div>
  );
}
