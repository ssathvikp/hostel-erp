import { cn } from "@/lib/cn";

import { TONES } from "./Figures";

/** One headline number with its label: a cell of a `figures` row. */
export function Tile({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  /** Green for money in, red for money still to come or work that is late. */
  tone?: keyof typeof TONES;
}) {
  return (
    <div className="p-3 md:p-4">
      <p className="text-sm text-slate-600">{label}</p>
      <p
        className={cn(
          "mt-0.5 text-xl font-semibold tabular-nums md:text-2xl",
          tone ? TONES[tone] : "text-slate-900",
        )}
      >
        {value}
      </p>
      {note && <p className="text-xs text-slate-500">{note}</p>}
    </div>
  );
}
