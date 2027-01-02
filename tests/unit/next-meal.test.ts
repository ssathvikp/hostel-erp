import { describe, expect, it } from "vitest";

import { nextMeal } from "@/features/mess/next-meal";
import { MEALS, type Meal, type MenuItem } from "@/features/mess/options";

/** 2026-12-28 is a Monday. */
const MONDAY = "2026-12-28";
const TUESDAY = "2026-12-29";
const at = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`);

const item = (weekday: number, meal: Meal): MenuItem => ({
  weekday,
  meal,
  items: `${meal} of day ${weekday}`,
});
const everyMeal = [1, 2, 3, 4, 5, 6, 7].flatMap((day) => MEALS.map((meal) => item(day, meal)));

describe("the next meal", () => {
  it.each([
    ["00:00", MONDAY, "breakfast"],
    ["09:59", MONDAY, "breakfast"],
    ["10:00", MONDAY, "lunch"],
    ["14:59", MONDAY, "lunch"],
    ["15:00", MONDAY, "snacks"],
    ["18:29", MONDAY, "snacks"],
    ["18:30", MONDAY, "dinner"],
    ["22:29", MONDAY, "dinner"],
    ["22:30", TUESDAY, "breakfast"],
    ["23:59", TUESDAY, "breakfast"],
  ])("at %s on a Monday is on %s: %s", (time, date, meal) => {
    expect(nextMeal(everyMeal, at(MONDAY, time))).toEqual({
      date,
      meal,
      items: `${meal} of day ${date === MONDAY ? 1 : 2}`,
    });
  });

  it("goes by the day in India, not in London", () => {
    // Still Monday evening in UTC.
    expect(nextMeal(everyMeal, new Date("2026-12-28T19:00:00Z"))).toMatchObject({
      date: TUESDAY,
      meal: "breakfast",
    });
  });

  it("passes over meals that are not on the menu, whatever order they are saved in", () => {
    const menu = [item(1, "dinner"), item(1, "breakfast")];
    expect(nextMeal(menu, at(MONDAY, "08:00"))).toMatchObject({ meal: "breakfast" });
    expect(nextMeal(menu, at(MONDAY, "11:00"))).toMatchObject({ date: MONDAY, meal: "dinner" });
  });

  it("looks across days with no food, and from Sunday into the new week", () => {
    expect(nextMeal([item(4, "lunch")], at(MONDAY, "12:00"))).toMatchObject({
      date: "2026-12-31",
      meal: "lunch",
    });
    expect(nextMeal([item(1, "lunch")], at("2027-01-03", "12:00"))).toMatchObject({
      date: "2027-01-04",
    });
  });

  it("reaches the same weekday next week when today's is over", () => {
    expect(nextMeal([item(1, "lunch")], at(MONDAY, "15:00"))).toEqual({
      date: "2027-01-04",
      meal: "lunch",
      items: "lunch of day 1",
    });
  });

  it("is nothing when no menu is saved", () => {
    expect(nextMeal([], at(MONDAY, "12:00"))).toBeNull();
  });
});
