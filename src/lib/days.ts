/** Calendar dates as YYYY-MM-DD, with no time zone involved. */

export function addDays(date: string, days: number): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** ISO weekday: 1 is Monday, 7 is Sunday. */
export function isoWeekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
}

const longDay = new Intl.DateTimeFormat("en-IN", {
  weekday: "long",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** "Friday, 25 Dec" */
export function dayLabel(date: string): string {
  return longDay.format(new Date(`${date}T00:00:00Z`));
}

/** Whether a value is a real calendar date the database accepts: not 2026-02-31, nor year 0. */
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const at = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(value);
}

/** A real calendar date from the URL, no later than `latest`; otherwise `latest`. */
export function dayParam(value: string | string[] | undefined, latest: string): string {
  return isCalendarDate(value) && value <= latest ? value : latest;
}
