import Link from "next/link";

import { cn } from "@/lib/cn";

import { focusRing } from "./styles";

export interface Figure {
  label: string;
  value: string;
  note?: string;
  href?: string;
  /** Marigold for something waiting, red for something late. */
  tone?: "waiting" | "late";
}

const TONES = { waiting: "text-amber-800", late: "text-red-700" } as const;

/**
 * A row of numbers on one sheet, read like a line in a register. Two to a
 * line on phones; the gaps between them are the background showing through.
 */
export function Figures({ items }: { items: readonly Figure[] }) {
  return (
    <div className="figures grid grid-cols-2 md:auto-cols-fr md:grid-flow-col md:grid-cols-none">
      {items.map(({ label, value, note, href, tone }) => {
        const body = (
          <dl>
            <dt className="text-sm text-slate-600">{label}</dt>
            <dd
              className={cn(
                "mt-0.5 text-xl font-semibold tabular-nums md:text-2xl",
                tone ? TONES[tone] : "text-slate-900",
              )}
            >
              {value}
            </dd>
            {note && <dd className="text-xs text-slate-500">{note}</dd>}
          </dl>
        );
        const cell = "block bg-white p-3 md:p-4";
        return href ? (
          <Link
            key={label}
            href={href}
            className={cn(cell, focusRing, "hover:bg-brand-50 focus-visible:-outline-offset-2")}
          >
            {body}
          </Link>
        ) : (
          <div key={label} className={cell}>
            {body}
          </div>
        );
      })}
    </div>
  );
}
