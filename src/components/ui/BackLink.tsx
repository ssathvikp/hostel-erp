import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

import { focusRing } from "./styles";

/** The way back to the list or page above, over a page's title. */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className={cn(
        "-ml-1 inline-flex max-w-full min-h-11 items-center gap-1 rounded pr-2 text-sm font-medium text-slate-600 hover:text-slate-900 max-md:-my-2 md:min-h-0 print:hidden",
        focusRing,
      )}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className="size-5 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="m12 5-5 5 5 5" />
      </svg>
      <span className="truncate">{children}</span>
    </Link>
  );
}
