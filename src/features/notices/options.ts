import { addDays } from "@/lib/days";
import { FORM_FILE_MAX_BYTES } from "@/lib/uploads";
import type { BadgeTone, SelectOption } from "@/components/ui";

/** What an owner can post on the notice board. */
export const NOTICE_KINDS = ["menu", "notice", "event", "rules"] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

export const NOTICE_KIND_LABELS: Record<NoticeKind, string> = {
  menu: "Food menu",
  notice: "Notice",
  event: "Event",
  rules: "House rules",
};

export const NOTICE_KIND_TONES: Record<NoticeKind, BadgeTone> = {
  menu: "success",
  notice: "info",
  event: "warning",
  rules: "neutral",
};

export const NOTICE_KIND_OPTIONS: readonly SelectOption[] = NOTICE_KINDS.map((kind) => ({
  value: kind,
  label: NOTICE_KIND_LABELS[kind],
}));

/** How long a notice stays on residents' pages, chosen when it is posted. */
export const NOTICE_STAYS = ["0", "1", "3", "7", "30", "always", "date"] as const;
export type NoticeStay = (typeof NOTICE_STAYS)[number];

const STAY_LABELS: Record<NoticeStay, string> = {
  "0": "Today only",
  "1": "Until tomorrow",
  "3": "3 days",
  "7": "1 week",
  "30": "30 days",
  always: "Until I remove it",
  date: "Choose the last day",
};

export const NOTICE_STAY_OPTIONS: readonly SelectOption[] = NOTICE_STAYS.map((stay) => ({
  value: stay,
  label: STAY_LABELS[stay],
}));

/** News goes out of date; a menu and the house rules do not. */
export const usualStay = (kind: string): NoticeStay =>
  kind === "notice" || kind === "event" ? "7" : "always";

/** The last day to show a notice, or null when it stays until it is removed. */
export function lastDay(
  stay: NoticeStay,
  today: string,
  chosen: string | null = null,
): string | null {
  if (stay === "always") return null;
  return stay === "date" ? chosen : addDays(today, Number(stay));
}

export const NOTICE_BUCKET = "hostel-notices";
export const NOTICE_FILE_MAX_BYTES = FORM_FILE_MAX_BYTES;

export const isPdf = (path: string) => path.endsWith(".pdf");
