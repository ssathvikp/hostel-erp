import type { OccupancyBed } from "./queries";

/** How a bed is drawn, wherever beds are drawn. */
export type Mark = "unbilled" | "paid" | "owes" | "free" | "closed";

export const MARKS: Record<Mark, string> = {
  unbilled: "bg-brand-600",
  paid: "bg-green-600",
  owes: "bg-red-600",
  free: "bg-white shadow-[inset_0_0_0_1.5px_var(--color-slate-400)]",
  // Hatched, so it never depends on colour alone.
  closed:
    "bg-[repeating-linear-gradient(135deg,var(--color-slate-300)_0_2px,var(--color-slate-100)_2px_5px)]",
};

/** The same order as `residentFeeStatus`: what is owed first, then a missing bill, then paid. */
export function markOf(
  bed: OccupancyBed,
  owed: ReadonlyMap<string, number>,
  unbilled: ReadonlySet<string>,
): Mark {
  if (bed.occupant) {
    const amount = owed.get(bed.occupant.id);
    if (amount !== undefined && amount > 0) return "owes";
    return amount === undefined || unbilled.has(bed.occupant.id) ? "unbilled" : "paid";
  }
  return bed.status === "available" ? "free" : bed.status === "occupied" ? "unbilled" : "closed";
}
