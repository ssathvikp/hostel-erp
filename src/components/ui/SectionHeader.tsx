import type { ReactNode } from "react";

/**
 * A section's title, what it is about and its buttons. On the page itself it
 * is a step below the page title; inside a `panel` (`inside`) a step smaller.
 */
export function SectionHeader({
  id,
  title,
  description,
  actions,
  inside = false,
}: {
  /** For the section's `aria-labelledby`. */
  id?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  inside?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h2
          id={id}
          className={
            inside
              ? "text-base font-semibold text-slate-900"
              : "text-lg leading-snug font-semibold text-slate-900"
          }
        >
          {title}
        </h2>
        {description && (
          <p className="mt-1 max-w-2xl text-sm text-pretty text-slate-600">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
