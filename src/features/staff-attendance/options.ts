import type { BadgeTone } from "@/components/ui";

/** How a day of work went, in the order it is asked. */
export const ATTENDANCE_STATUSES = ["present", "half_day", "absent", "leave", "week_off"] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  present: "Present",
  half_day: "Half day",
  absent: "Absent",
  leave: "Leave",
  week_off: "Week off",
};

/** One letter for a column of the month. */
export const ATTENDANCE_LETTERS: Record<AttendanceStatus, string> = {
  present: "P",
  half_day: "H",
  absent: "A",
  leave: "L",
  week_off: "W",
};

export const ATTENDANCE_TONES: Record<AttendanceStatus, BadgeTone> = {
  present: "success",
  half_day: "warning",
  absent: "warning",
  leave: "info",
  week_off: "neutral",
};
