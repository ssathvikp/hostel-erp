"use client";

import { useId, useState, type ReactNode } from "react";

import { cn } from "@/lib/cn";

import { focusRing } from "./styles";

/**
 * Folds something needed only now and then, such as filters, behind its
 * title on phones, so the list below starts on the first screen. From
 * tablets up the content is simply shown.
 */
export function PhoneCollapse({
  title,
  defaultOpen = false,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className="mb-4 md:mb-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className={cn(
          "flex min-h-11 w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-800 md:hidden",
          focusRing,
        )}
      >
        {title}
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          className={cn("size-5 text-slate-500 transition-transform", open && "rotate-180")}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="m5 7.5 5 5 5-5" />
        </svg>
      </button>
      <div id={id} className={cn("max-md:mt-3", !open && "max-md:hidden")}>
        {children}
      </div>
    </div>
  );
}
