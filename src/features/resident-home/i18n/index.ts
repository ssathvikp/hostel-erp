/**
 * The resident's page in their own language. English is written in the code
 * and doubles as the key, so a missing translation shows English, never a
 * blank. What people type (messages, notices, names) is never touched here.
 */
export const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी" },
  { code: "te", label: "తెలుగు" },
  { code: "ta", label: "தமிழ்" },
] as const;
export type Language = (typeof LANGUAGES)[number]["code"];
export type Dictionary = Readonly<Record<string, string>>;
export type Translate = (text: string, values?: Record<string, string | number>) => string;

export const LANGUAGE_COOKIE = "home_language";

export const isLanguage = (value: unknown): value is Language =>
  LANGUAGES.some(({ code }) => code === value);

/** The first language in an Accept-Language header that the page has. */
export function preferredLanguage(header: string | null): Language {
  for (const part of (header ?? "").split(",")) {
    const code = part.trim().slice(0, 2).toLowerCase();
    if (isLanguage(code)) return code;
  }
  return "en";
}

/** Looks text up, then fills in `{name}` and the like. */
export function translator(dictionary: Dictionary): Translate {
  return (text, values = {}) =>
    (dictionary[text] ?? text).replace(/\{(\w+)\}/g, (whole, key: string) =>
      key in values ? String(values[key]) : whole,
    );
}

export const english = translator({});

/** For a field that may have no error. */
export const tError = (t: Translate, error: string | undefined) => (error ? t(error) : undefined);

/** Dates as the reader writes them, always with the digits on their money. */
export function dateFormats(language: Language) {
  const locale = `${language}-IN-u-nu-latn`;
  const format = (options: Intl.DateTimeFormatOptions) => {
    const formatter = new Intl.DateTimeFormat(locale, options);
    return (value: string) => formatter.format(new Date(value));
  };
  return {
    /** A calendar date: "11 Nov 2026". */
    day: format({ dateStyle: "medium", timeZone: "UTC" }),
    /** "Tuesday, 29 Dec". */
    weekday: format({ weekday: "long", day: "numeric", month: "short", timeZone: "UTC" }),
    month: format({ month: "long", year: "numeric", timeZone: "UTC" }),
    /** The day of a moment, in India. */
    postedOn: format({ dateStyle: "medium", timeZone: "Asia/Kolkata" }),
    time: format({ dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }),
  };
}
export type DateFormats = ReturnType<typeof dateFormats>;
