import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { COMPLAINT_STATUS_LABELS } from "@/features/complaints/options";
import { MEAL_LABELS } from "@/features/mess/options";
import { NOTICE_KIND_LABELS } from "@/features/notices/options";
import { RESIDENT_NOTIFICATIONS } from "@/features/push/messages";
import {
  dateFormats,
  preferredLanguage,
  translator,
  type Dictionary,
} from "@/features/resident-home/i18n";
import { hi } from "@/features/resident-home/i18n/hi";
import { ta } from "@/features/resident-home/i18n/ta";
import { te } from "@/features/resident-home/i18n/te";

const DICTIONARIES: [string, Dictionary][] = [
  ["hi", hi],
  ["te", te],
  ["ta", ta],
];

function sources(folder: string): string[] {
  return readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => readFileSync(join(folder, file), "utf8"));
}

/** Every text the resident's page asks for: t("..."), including both sides of a choice. */
function textsInCode(): Set<string> {
  const texts = new Set<string>();
  for (const code of [
    ...sources("src/app/home"),
    ...sources("src/app/resident"),
    ...sources("src/features"),
    ...sources("src/components"),
  ]) {
    for (const [, inside] of code.matchAll(/\bt\(\s*((?:[^()"]|"[^"\n]*")*?)\)/g)) {
      // Not what fills the placeholders in, nor what a choice compares with.
      const text = inside.replace(/,\s*\{[\s\S]*$/, "").replace(/===\s*"[^"]*"/g, "");
      for (const [, literal] of text.matchAll(/"([^"\n]+)"/g)) texts.add(literal);
    }
    // The values can hold calls of their own, which the search above stops at.
    for (const [, literal] of code.matchAll(/\bt\(\s*"([^"\n]+)"/g)) texts.add(literal);
  }
  return texts;
}

/** Messages a resident's action can answer with. */
function messagesFromActions(): Set<string> {
  const messages = new Set<string>();
  for (const file of [
    "src/features/conversations/home-actions.ts",
    "src/features/upi/resident-actions.ts",
    "src/features/leaving/home-actions.ts",
    "src/features/resident-accounts/home-actions.ts",
  ]) {
    const code = readFileSync(file, "utf8").replace(/^import[\s\S]*?;$/gm, "");
    for (const [, literal] of code.matchAll(/"([A-Z][^"\n]* [^"\n]*)"/g)) messages.add(literal);
  }
  return messages;
}

describe.each(DICTIONARIES)("the resident's page in %s", (_code, dictionary) => {
  it("translates everything the page says", () => {
    const used = textsInCode();
    // The search itself works.
    expect(used.size).toBeGreaterThan(80);
    const labels = [MEAL_LABELS, NOTICE_KIND_LABELS, COMPLAINT_STATUS_LABELS].flatMap(
      (map) => Object.values(map) as string[],
    );
    const notifications = Object.values(RESIDENT_NOTIFICATIONS).map(({ text }) => text);
    // Text handed to a component, which translates it.
    const page = readFileSync("src/app/home/[token]/page.tsx", "utf8");
    const handed = [...page.matchAll(/description="([^"]+)"/g)].map(([, text]) => text);
    expect(handed).not.toEqual([]);
    const needed = [...used, ...messagesFromActions(), ...labels, ...notifications, ...handed];
    expect([...new Set(needed)].filter((text) => !(text in dictionary))).toEqual([]);
  });

  it("keeps every placeholder and number, and leaves nothing blank", () => {
    const marks = (text: string) => (text.match(/\{\w+\}|\d+/g) ?? []).toSorted();
    for (const [english, translated] of Object.entries(dictionary)) {
      expect(translated.trim(), english).not.toBe("");
      expect(marks(translated), english).toEqual(marks(english));
    }
  });
});

describe("choosing the words", () => {
  it("fills in names, and shows English rather than nothing", () => {
    const t = translator({ "Hello {name}": "नमस्ते {name}" });
    expect(t("Hello {name}", { name: "Asha" })).toBe("नमस्ते Asha");
    expect(t("Not translated yet")).toBe("Not translated yet");
    // A name that looks like a placeholder is left as typed.
    expect(t("Hello {name}", { name: "{name}" })).toBe("नमस्ते {name}");
  });

  it("follows the phone's language when the page has it", () => {
    expect(preferredLanguage("te-IN,te;q=0.9,en;q=0.8")).toBe("te");
    expect(preferredLanguage("fr-FR,hi;q=0.5")).toBe("hi");
    expect(preferredLanguage(null)).toBe("en");
  });

  it("writes dates with the digits people see on their money", () => {
    for (const language of ["en", "hi", "te", "ta"] as const) {
      expect(dateFormats(language).day("2026-11-11")).toMatch(/11.*2026/);
    }
  });
});
