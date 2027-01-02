"use client";

import { useEffect, useState } from "react";

import { useT } from "@/features/resident-home/i18n/client";
import { cn } from "@/lib/cn";

import { focusRing } from "./ui/styles";

/** The browser's own translator. The text never leaves the device. */
interface BrowserTranslator {
  Translator: {
    create(options: { sourceLanguage: string; targetLanguage: string }): Promise<{
      translate(text: string): Promise<string>;
    }>;
  };
  LanguageDetector: {
    create(): Promise<{ detect(text: string): Promise<{ detectedLanguage?: string }[]> }>;
  };
}

/** A wrong amount, date or phone number is worse than no translation. */
const numbers = (text: string) => (text.normalize("NFKC").match(/\d+/g) ?? []).toSorted().join(" ");

async function translate(text: string, target: string): Promise<string | null> {
  const browser = window as unknown as BrowserTranslator;
  const [best] = await (await browser.LanguageDetector.create()).detect(text);
  const source = best?.detectedLanguage?.slice(0, 2);
  if (!source || source === "un" || source === target) return null;
  const translator = await browser.Translator.create({
    sourceLanguage: source,
    targetLanguage: target,
  });
  const result = await translator.translate(text);
  return numbers(result) === numbers(text) ? result : null;
}

/**
 * Text someone wrote, with a Translate button where the browser has its own
 * translator (Chrome on computers, for now). The original is always a tap away.
 */
export function Translatable({
  text,
  language,
  own = false,
  className,
}: {
  text: string;
  /** The reader's language; the browser's own when left out. */
  language?: string;
  /** Written by the reader's own side, so there is nothing to translate. */
  own?: boolean;
  className?: string;
}) {
  const t = useT();
  const [available, setAvailable] = useState(false);
  const [state, setState] = useState<"original" | "working" | "translated" | "failed">("original");
  const [translated, setTranslated] = useState("");

  useEffect(() => {
    setAvailable("Translator" in window && "LanguageDetector" in window);
  }, []);

  const target = () => language ?? navigator.language.slice(0, 2);

  return (
    <div className="space-y-1">
      <p className={className} lang={state === "translated" ? target() : undefined}>
        {state === "translated" ? translated : text}
      </p>
      {state === "translated" && (
        <p className="text-xs text-slate-600">
          {t("Translated by your browser. It may be wrong.")}
        </p>
      )}
      {state === "failed" && (
        <p role="status" className="text-xs text-slate-600">
          {t("Could not translate.")}
        </p>
      )}
      {available && !own && state !== "failed" && (
        <button
          type="button"
          disabled={state === "working"}
          className={cn(
            "min-h-11 rounded text-sm font-medium text-brand-700 max-md:-my-1 md:min-h-8",
            focusRing,
          )}
          onClick={async () => {
            if (state === "translated") return setState("original");
            setState("working");
            try {
              const result = translated || (await translate(text, target()));
              setTranslated(result ?? "");
              setState(result ? "translated" : "failed");
            } catch {
              // No model for this pair of languages, or it could not load.
              setState("failed");
            }
          }}
        >
          {t(
            state === "translated"
              ? "Show original"
              : state === "working"
                ? "Translating"
                : "Translate",
          )}
        </button>
      )}
    </div>
  );
}
