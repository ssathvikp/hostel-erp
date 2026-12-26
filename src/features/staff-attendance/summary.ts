import { addDays } from "@/lib/days";

import { ATTENDANCE_LABELS, ATTENDANCE_STATUSES, type AttendanceStatus } from "./options";

export interface AttendanceMark {
  status: AttendanceStatus;
  note: string | null;
}

/** One person's month as the database returns it. */
export interface MonthPerson {
  id: string;
  name: string;
  job: string;
  joinedOn: string;
  leftOn: string | null;
  /** By day, YYYY-MM-DD. */
  marks: Readonly<Record<string, AttendanceMark>>;
}

export type DayCounts = Record<AttendanceStatus, number> & { unmarked: number };

/** Every day of the month that contains `month`, a YYYY-MM-DD date. */
export function monthDays(month: string): string[] {
  const first = `${month.slice(0, 7)}-01`;
  const days: string[] = [];
  for (let day = first; day.startsWith(month.slice(0, 7)); day = addDays(day, 1)) days.push(day);
  return days;
}

export type DayState = AttendanceStatus | "unmarked" | "outside";

/**
 * A day with no mark is "unmarked", never present or absent. Days before
 * someone joined, after they left, or still to come are "outside".
 */
export function dayState(person: MonthPerson, day: string, today: string): DayState {
  if (day > today || day < person.joinedOn || (person.leftOn !== null && day > person.leftOn)) {
    return "outside";
  }
  return person.marks[day]?.status ?? "unmarked";
}

export function countDays(person: MonthPerson, month: string, today: string): DayCounts {
  const counts: DayCounts = {
    present: 0,
    half_day: 0,
    absent: 0,
    leave: 0,
    week_off: 0,
    unmarked: 0,
  };
  for (const day of monthDays(month)) {
    const state = dayState(person, day, today);
    if (state !== "outside") counts[state] += 1;
  }
  return counts;
}

/** "24 present · 1 half day · 2 absent", leaving out what did not happen. */
export function countsLine(counts: DayCounts): string {
  return ATTENDANCE_STATUSES.filter((status) => counts[status] > 0)
    .map((status) => `${counts[status]} ${ATTENDANCE_LABELS[status].toLowerCase()}`)
    .join(" · ");
}

export function unmarkedLine({ unmarked }: DayCounts): string {
  return unmarked === 0 ? "" : `${unmarked} ${unmarked === 1 ? "day" : "days"} not marked`;
}
