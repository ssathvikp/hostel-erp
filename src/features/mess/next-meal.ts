import { addDays, isoWeekday } from "@/lib/days";
import { todayIst } from "@/lib/validation/fields";

import { MEALS, type Meal, type MenuItem } from "./options";

/** When each meal is over, in India. Hostels do not enter their own times. */
const OVER_AT: Record<Meal, string> = {
  breakfast: "10:00",
  lunch: "15:00",
  snacks: "18:30",
  dinner: "22:30",
};

const clock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

export interface NextMeal {
  date: string;
  meal: Meal;
  items: string;
}

/** The meal being served or coming next, up to a week ahead. */
export function nextMeal(meals: readonly MenuItem[], now: Date = new Date()): NextMeal | null {
  const today = todayIst(now);
  const time = clock.format(now);
  for (let ahead = 0; ahead <= 7; ahead++) {
    const date = addDays(today, ahead);
    for (const meal of MEALS) {
      if (ahead === 0 && time >= OVER_AT[meal]) continue;
      const item = meals.find((m) => m.meal === meal && m.weekday === isoWeekday(date));
      if (item) return { date, meal, items: item.items };
    }
  }
  return null;
}
