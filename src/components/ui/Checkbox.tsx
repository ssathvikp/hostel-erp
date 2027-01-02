import type { InputHTMLAttributes, ReactNode } from "react";

import { cn } from "@/lib/cn";

import { describedBy, fieldIds } from "./Field";
import { focusRing } from "./styles";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
}

export function Checkbox({ id, label, hint, error, className, ...props }: CheckboxProps) {
  const ids = fieldIds(id);
  return (
    <div className="flex items-start gap-2.5">
      <input
        id={id}
        name={props.name ?? id}
        type="checkbox"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        className={cn(
          "size-5 md:mt-0.5 md:size-4 shrink-0 rounded border-slate-300 accent-brand-600",
          focusRing,
          className,
        )}
        {...props}
      />
      <div className="min-w-0 text-sm">
        <label
          htmlFor={id}
          // Reaches past its text on phones, for a thumb.
          className="font-medium text-slate-800 max-md:-my-3 max-md:block max-md:py-3"
        >
          {label}
        </label>
        {hint && !error && (
          <p id={ids.hint} className="relative text-xs text-slate-500">
            {hint}
          </p>
        )}
        {error && (
          <p id={ids.error} className="text-xs text-red-600">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
