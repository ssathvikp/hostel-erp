export const MEALS = ["breakfast", "lunch", "snacks", "dinner"] as const;
export type Meal = (typeof MEALS)[number];

export const MEAL_LABELS: Record<Meal, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  snacks: "Snacks",
  dinner: "Dinner",
};

/** ISO weekdays: 1 is Monday. */
export const WEEKDAYS = [
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
  { value: 7, label: "Sunday" },
] as const;

export interface MenuItem {
  weekday: number;
  meal: Meal;
  items: string;
}

export const isMeal = (value: unknown): value is Meal => MEALS.includes(value as Meal);

export const NIGHT_STATUSES = ["present", "absent", "leave"] as const;
export type NightStatus = (typeof NIGHT_STATUSES)[number];

export const NIGHT_STATUS_LABELS: Record<NightStatus, string> = {
  present: "Present",
  absent: "Absent",
  leave: "On leave",
};
