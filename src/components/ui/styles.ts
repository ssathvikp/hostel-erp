/**
 * Shared class fragments so every interactive control has the same, clearly
 * visible keyboard focus ring.
 */
export const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";

/**
 * As tall as a button, so a field and its button line up. 16px text on
 * phones: iOS zooms the page into any smaller field.
 */
export const fieldBase =
  "block w-full rounded-md border bg-white min-h-11 px-3 py-2 text-base text-slate-900 md:min-h-10 md:text-sm placeholder:text-slate-500 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-brand-600";

export function fieldBorder(invalid: boolean) {
  return invalid ? "border-red-500" : "border-slate-300";
}
