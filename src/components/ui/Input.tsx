import type { InputHTMLAttributes, ReactNode } from "react";

import { cn } from "@/lib/cn";

import { describedBy, Field } from "./Field";
import { fieldBase, fieldBorder } from "./styles";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
}

/** The browser's own "Choose file" button, drawn like one of ours. */
const filePart =
  "file:mr-3 file:rounded file:border-0 file:bg-slate-100 file:px-3 file:py-1 file:text-sm file:font-medium file:text-slate-900";

export function Input({ id, label, hint, error, required, className, ...props }: InputProps) {
  return (
    <Field id={id} label={label} required={required} hint={hint} error={error}>
      <input
        id={id}
        name={props.name ?? id}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, hint, error)}
        className={cn(
          fieldBase,
          fieldBorder(Boolean(error)),
          props.type === "file" && filePart,
          className,
        )}
        {...props}
      />
    </Field>
  );
}
