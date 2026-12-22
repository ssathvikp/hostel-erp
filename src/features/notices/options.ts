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

export const NOTICE_BUCKET = "hostel-notices";
export const NOTICE_FILE_MAX_BYTES = 5 * 1024 * 1024;

export const isPdf = (path: string) => path.endsWith(".pdf");
