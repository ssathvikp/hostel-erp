import "server-only";

import { cookies, headers } from "next/headers";

import { hi } from "./hi";
import {
  isLanguage,
  LANGUAGE_COOKIE,
  preferredLanguage,
  type Dictionary,
  type Language,
} from "./index";
import { ta } from "./ta";
import { te } from "./te";

const DICTIONARIES: Record<Language, Dictionary> = { en: {}, hi, te, ta };

export const dictionaryFor = (language: Language) => DICTIONARIES[language];

/** What the resident chose on this phone, or the phone's own language. */
export async function getLanguage(): Promise<{
  language: Language;
  dictionary: Dictionary;
  /** False until they have picked one, so the page can ask once. */
  chosen: boolean;
}> {
  const chosen = (await cookies()).get(LANGUAGE_COOKIE)?.value;
  const language = isLanguage(chosen)
    ? chosen
    : preferredLanguage((await headers()).get("accept-language"));
  return { language, dictionary: DICTIONARIES[language], chosen: isLanguage(chosen) };
}
