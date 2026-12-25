"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";

import { Button, focusRing, Input } from "@/components/ui";
import { cn } from "@/lib/cn";

import { RANGE_LABELS, RANGE_PRESETS, type DashboardRange, type RangePreset } from "../range";

/**
 * This month, last month or a custom range (E8-T4). The choice is written to
 * the URL; the server validates it and explains anything it rejects.
 *
 * These are plain GET forms, not router.push in a transition: that sometimes
 * never committed on a busy page (see AppShell for the React bug), leaving
 * the old range on screen. A form also works before the page has hydrated.
 */
export function RangeFilter({ range, today }: { range: DashboardRange; today: string }) {
  const pathname = usePathname();
  const [custom, setCustom] = useState(range.preset === "custom");
  const selected: RangePreset = custom ? "custom" : range.preset;

  return (
    <div className="flex flex-wrap items-end gap-3">
      <form action={pathname} method="get">
        <div role="group" aria-label="Date range" className="inline-flex rounded-md shadow-xs">
          {RANGE_PRESETS.map((preset, i) => (
            <button
              key={preset}
              type={preset === "custom" ? "button" : "submit"}
              name="range"
              value={preset}
              aria-pressed={selected === preset}
              onClick={preset === "custom" ? () => setCustom(true) : undefined}
              className={cn(
                "border border-slate-300 min-h-11 px-3 py-2 text-sm font-medium md:min-h-0",
                focusRing,
                i === 0 && "rounded-l-md",
                i === RANGE_PRESETS.length - 1 && "rounded-r-md",
                i > 0 && "-ml-px",
                selected === preset
                  ? "relative z-10 border-brand-600 bg-brand-50 text-brand-700"
                  : "bg-white text-slate-700 hover:bg-slate-50",
              )}
            >
              {RANGE_LABELS[preset]}
            </button>
          ))}
        </div>
      </form>

      {custom && (
        <form
          action={pathname}
          method="get"
          className="flex flex-wrap items-end gap-2"
          aria-label="Custom range"
        >
          <input type="hidden" name="range" value="custom" />
          <Input
            id="range-from"
            name="from"
            type="date"
            label="From"
            max={today}
            defaultValue={range.preset === "custom" ? range.from : ""}
            required
            className="w-40"
          />
          <Input
            id="range-to"
            name="to"
            type="date"
            label="To"
            defaultValue={range.preset === "custom" ? range.to : ""}
            required
            className="w-40"
          />
          <Button type="submit" variant="secondary">
            Apply
          </Button>
        </form>
      )}
    </div>
  );
}
