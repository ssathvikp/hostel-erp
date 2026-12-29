/** How a bed is drawn, wherever beds are drawn. */
export type Mark = "taken" | "owes" | "free" | "closed";

export const MARKS: Record<Mark, string> = {
  taken: "bg-brand-600",
  owes: "bg-amber-400",
  free: "bg-white shadow-[inset_0_0_0_1.5px_var(--color-slate-400)]",
  // Hatched, so it never depends on colour alone.
  closed:
    "bg-[repeating-linear-gradient(135deg,var(--color-slate-300)_0_2px,var(--color-slate-100)_2px_5px)]",
};
