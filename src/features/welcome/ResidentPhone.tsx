"use client";

import { useState } from "react";

import { focusRing } from "@/components/ui/styles";
import { cn } from "@/lib/cn";

export interface PhoneText {
  code: string;
  label: string;
  hello: string;
  bed: string;
  items: { label: string; detail: string }[];
}

/** The resident's page, in the words the app really uses in each language. */
export function ResidentPhone({ languages }: { languages: readonly PhoneText[] }) {
  const [chosen, setChosen] = useState(languages[0].code);
  const text = languages.find(({ code }) => code === chosen) ?? languages[0];
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Language of the example" className="flex flex-wrap gap-2">
        {languages.map(({ code, label }) => (
          <button
            key={code}
            type="button"
            lang={code}
            aria-pressed={code === chosen}
            onClick={() => setChosen(code)}
            className={cn(
              "min-h-11 rounded-md border px-4 text-sm font-medium",
              focusRing,
              code === chosen
                ? "border-brand-600 bg-brand-600 text-white"
                : "border-slate-300 bg-white hover:bg-slate-50",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div
        role="img"
        aria-label={`A resident's page in ${text.label}: rent, food menu, notices, complaints and messages`}
        lang={text.code}
        className="max-w-sm overflow-hidden rounded-[1.75rem] border-[6px] border-slate-900 bg-slate-50"
      >
        <div className="border-b border-brand-900 bg-brand-800 px-5 pt-6 pb-5 text-white">
          <p className="text-2xl font-semibold">{text.hello}</p>
          <p className="mt-1 text-sm text-brand-50">{text.bed}</p>
        </div>
        <div className="p-3">
          <div className="panel divide-y divide-slate-100">
            {text.items.map((item) => (
              <div key={item.label} className="px-4 py-2.5">
                <p className="font-semibold">{item.label}</p>
                <p className="text-sm text-slate-600">{item.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
