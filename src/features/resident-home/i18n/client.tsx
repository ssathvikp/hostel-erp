"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useMemo, useState, useTransition, type ReactNode } from "react";

import { Modal } from "@/components/ui/Modal";
import { focusRing } from "@/components/ui/styles";
import { cn } from "@/lib/cn";

import {
  english,
  LANGUAGE_COOKIE,
  LANGUAGES,
  translator,
  type Dictionary,
  type Language,
  type Translate,
} from "./index";

const LanguageContext = createContext<{ language: Language; t: Translate }>({
  language: "en",
  t: english,
});

/** Only the chosen language is sent to the phone. */
export function LanguageProvider({
  language,
  dictionary,
  children,
}: {
  language: Language;
  dictionary: Dictionary;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ language, t: translator(dictionary) }), [language, dictionary]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

/** English anywhere outside the resident's page. */
export const useT = () => useContext(LanguageContext).t;
export const useLanguage = () => useContext(LanguageContext).language;

const YEAR_SECONDS = 365 * 24 * 60 * 60;

function saveLanguage(code: Language) {
  // Kept for /home alone before residents could sign in at /resident.
  document.cookie = `${LANGUAGE_COOKIE}=; path=/home; max-age=0; samesite=lax`;
  document.cookie = `${LANGUAGE_COOKIE}=${code}; path=/; max-age=${YEAR_SECONDS}; samesite=lax`;
}

/** Asks for the language once, on the first visit from a phone. */
export function LanguageWelcome() {
  const { language, t } = useContext(LanguageContext);
  const router = useRouter();
  const [open, setOpen] = useState(true);
  return (
    <Modal
      open={open}
      // Closed without choosing, and after choosing: the answer is kept either way.
      onClose={() => {
        if (!document.cookie.includes(`${LANGUAGE_COOKIE}=`)) saveLanguage(language);
        setOpen(false);
      }}
      title={t("Choose your language")}
      description={t("You can change this any time in Settings.")}
    >
      <div className="grid grid-cols-2 gap-3">
        {LANGUAGES.map(({ code, label }) => (
          <button
            key={code}
            type="button"
            lang={code}
            onClick={() => {
              saveLanguage(code);
              setOpen(false);
              router.refresh();
            }}
            className={cn(
              "min-h-14 rounded-md border border-slate-300 bg-white px-3 text-base font-medium text-slate-900 hover:border-brand-600 hover:bg-brand-50",
              focusRing,
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </Modal>
  );
}

export function LanguagePicker() {
  const { language, t } = useContext(LanguageContext);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div role="group" aria-label={t("Language")} className="flex flex-wrap gap-2">
      {LANGUAGES.map(({ code, label }) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={code === language}
          disabled={pending}
          onClick={() => {
            saveLanguage(code);
            startTransition(() => router.refresh());
          }}
          className={cn(
            "min-h-11 rounded-md px-3 text-sm font-medium",
            focusRing,
            code === language
              ? "bg-brand-600 text-white"
              : "bg-white text-slate-800 hover:bg-brand-50",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
