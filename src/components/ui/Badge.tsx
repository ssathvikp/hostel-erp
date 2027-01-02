import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

const tones = {
  neutral: "bg-slate-100 text-slate-600",
  success: "bg-slate-100 text-slate-900",
  warning: "bg-white text-slate-900 ring-1 ring-slate-400 ring-inset",
  paid: "bg-green-50 text-green-700",
  danger: "bg-red-50 text-red-700",
  info: "bg-slate-200 text-slate-900",
} as const;

export type BadgeTone = keyof typeof tones;

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded px-2 py-0.5 text-xs font-medium",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
