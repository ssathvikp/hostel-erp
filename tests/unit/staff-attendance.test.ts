import { describe, expect, it } from "vitest";

import { attendanceCsv } from "@/features/staff-attendance/csv";
import {
  countDays,
  countsLine,
  dayState,
  monthDays,
  unmarkedLine,
  type MonthPerson,
} from "@/features/staff-attendance/summary";

const cook = (overrides: Partial<MonthPerson> = {}): MonthPerson => ({
  id: "1",
  name: "Raju",
  job: "cook",
  joinedOn: "2020-01-01",
  leftOn: null,
  marks: {},
  ...overrides,
});
const mark = (status: "present" | "half_day" | "absent" | "leave" | "week_off") => ({
  status,
  note: null,
});

describe("a month of attendance", () => {
  it("has the right days, leap years included", () => {
    expect(monthDays("2026-02-01")).toHaveLength(28);
    expect(monthDays("2028-02-01").at(-1)).toBe("2028-02-29");
    expect(monthDays("2026-12-15")[0]).toBe("2026-12-01");
  });

  it("counts each kind of day, and the days nobody marked", () => {
    const person = cook({
      marks: {
        "2026-02-01": mark("week_off"),
        "2026-02-02": mark("present"),
        "2026-02-03": mark("half_day"),
        "2026-02-04": mark("absent"),
        "2026-02-05": mark("leave"),
        "2026-02-06": mark("present"),
      },
    });
    const counts = countDays(person, "2026-02-01", "2026-12-26");
    expect(counts).toEqual({
      present: 2,
      half_day: 1,
      absent: 1,
      leave: 1,
      week_off: 1,
      unmarked: 22,
    });
    expect(countsLine(counts)).toBe("2 present · 1 half day · 1 absent · 1 leave · 1 week off");
    expect(unmarkedLine(counts)).toBe("22 days not marked");
  });

  it("starts when someone joins and stops when they leave", () => {
    const person = cook({ joinedOn: "2026-02-10", leftOn: "2026-02-12" });
    expect(countDays(person, "2026-02-01", "2026-12-26").unmarked).toBe(3);
    expect(dayState(person, "2026-02-09", "2026-12-26")).toBe("outside");
    expect(dayState(person, "2026-02-13", "2026-12-26")).toBe("outside");
  });

  it("does not count a mark outside the dates someone was employed", () => {
    const person = cook({ joinedOn: "2026-02-10", marks: { "2026-02-09": mark("absent") } });
    expect(countDays(person, "2026-02-01", "2026-12-26").absent).toBe(0);
  });

  it("does not call days still to come unmarked", () => {
    expect(countDays(cook(), "2026-12-01", "2026-12-03").unmarked).toBe(3);
  });
});

it("writes a spreadsheet that runs no formula from a name", () => {
  const csv = attendanceCsv(
    [cook({ name: "=HYPERLINK(1)", marks: { "2026-02-02": mark("half_day") } })],
    "2026-02-01",
    "2026-12-26",
  );
  const [header, row] = csv.split("\r\n");
  expect(header.split(",")).toHaveLength(2 + 28 + 6);
  expect(row).toMatch(/^'=HYPERLINK\(1\),Cook,,H,,/);
  expect(row).toMatch(/,0,1,0,0,0,27$/);
});
