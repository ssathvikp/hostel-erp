import type { ReactNode } from "react";

import { KeyTag } from "@/components/shell/KeyTag";
import { LegalFooter } from "@/components/shell/LegalFooter";
import { LanguagePicker, LanguageProvider } from "@/features/resident-home/i18n/client";
import type { Dictionary, Language } from "@/features/resident-home/i18n";

/** What surrounds the resident's sign-in and set-up pages, in their language. */
export function ResidentDoor({
  language,
  dictionary,
  title,
  children,
}: {
  language: Language;
  dictionary: Dictionary;
  title: string;
  children: ReactNode;
}) {
  return (
    <LanguageProvider language={language} dictionary={dictionary}>
      <div lang={language} className="flex min-h-dvh flex-col bg-slate-50">
        <header className="bg-brand-800 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-5 text-white">
          <div className="mx-auto flex max-w-md items-center gap-3 px-4">
            <KeyTag className="h-9 w-auto shrink-0" />
            <h1 className="text-2xl font-semibold">{title}</h1>
          </div>
        </header>
        <main className="mx-auto w-full max-w-md flex-1 space-y-5 px-4 py-6">
          {children}
          <LanguagePicker />
        </main>
        <LegalFooter className="pb-6" />
      </div>
    </LanguageProvider>
  );
}
