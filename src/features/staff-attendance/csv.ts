import { STAFF_JOB_LABELS, type StaffJob } from "@/features/staff/options";
import { toCsv } from "@/lib/csv";

import { ATTENDANCE_LABELS, ATTENDANCE_LETTERS, ATTENDANCE_STATUSES } from "./options";
import { countDays, dayState, monthDays, type MonthPerson } from "./summary";

/** The month as a spreadsheet: one row per person, one column per day, then totals. */
export function attendanceCsv(
  people: readonly MonthPerson[],
  month: string,
  today: string,
): string {
  const days = monthDays(month);
  return toCsv([
    [
      "Name",
      "Job",
      ...days,
      ...ATTENDANCE_STATUSES.map((status) => ATTENDANCE_LABELS[status]),
      "Not marked",
    ],
    ...people.map((person) => {
      const counts = countDays(person, month, today);
      return [
        person.name,
        STAFF_JOB_LABELS[person.job as StaffJob],
        ...days.map((day) => {
          const state = dayState(person, day, today);
          return state === "outside" || state === "unmarked" ? "" : ATTENDANCE_LETTERS[state];
        }),
        ...ATTENDANCE_STATUSES.map((status) => String(counts[status])),
        String(counts.unmarked),
      ];
    }),
  ]);
}
