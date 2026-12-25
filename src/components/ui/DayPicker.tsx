import Link from "next/link";

import { addDays, dayLabel } from "@/lib/days";

import { Button, buttonClass } from "./Button";
import { Input } from "./Input";

/** Steps through days in the URL (`?day=`). A plain GET form, so it needs no script. */
export function DayPicker({
  path,
  day,
  max,
  extra = {},
}: {
  path: string;
  day: string;
  max: string;
  /** Other query parameters to keep. */
  extra?: Record<string, string>;
}) {
  const href = (to: string) => `${path}?${new URLSearchParams({ ...extra, day: to })}`;
  const link = buttonClass({ variant: "secondary" });
  return (
    <div className="grid grid-cols-2 items-end gap-3 md:flex md:flex-wrap">
      <Link href={href(addDays(day, -1))} className={link}>
        Day before
      </Link>
      <form
        action={path}
        method="get"
        className="order-last col-span-2 flex items-end gap-2 *:first-of-type:min-w-0 md:order-none"
      >
        {Object.entries(extra).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <Input
          key={day}
          id="day"
          type="date"
          label={dayLabel(day)}
          max={max}
          defaultValue={day}
          required
        />
        <Button type="submit" variant="secondary">
          Go
        </Button>
      </form>
      {day < max && (
        <Link href={href(addDays(day, 1))} className={link}>
          Day after
        </Link>
      )}
    </div>
  );
}
