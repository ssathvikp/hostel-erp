import type { ReactNode } from "react";

import { BackLink } from "@/components/ui";

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** The list or page above this one, for a page that is not in the menu. */
  back?: { href: string; label: ReactNode };
}) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end md:mb-6 sm:justify-between">
      <div className="min-w-0">
        {back && (
          <div className="md:mb-1">
            <BackLink href={back.href}>{back.label}</BackLink>
          </div>
        )}
        <h1 className="text-2xl leading-tight font-semibold text-slate-900 md:text-3xl">{title}</h1>
        {description && (
          <p className="mt-1 max-w-2xl text-sm text-pretty text-slate-600">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
