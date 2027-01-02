import Link from "next/link";

import { cn } from "@/lib/cn";

import { focusRing } from "./styles";

export interface FilterTab {
  href: string;
  label: string;
  active: boolean;
}

/** Two to four views of one list, side by side, such as "Inside now" and "Everyone". */
export function FilterTabs({ label, items }: { label: string; items: readonly FilterTab[] }) {
  return (
    <nav aria-label={label}>
      <ul className="inline-flex text-sm font-medium">
        {items.map((item) => (
          <li key={item.href} className="group -ml-px first:ml-0">
            <Link
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center border px-4 group-first:rounded-l-md group-last:rounded-r-md md:min-h-10",
                focusRing,
                item.active
                  ? "relative z-10 border-brand-600 bg-brand-50 text-slate-900"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
              )}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
