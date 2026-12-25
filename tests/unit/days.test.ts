import { describe, expect, it } from "vitest";

import { dayParam, isCalendarDate } from "@/lib/days";

describe("calendar dates from the URL", () => {
  it("accepts real dates only, so a bad link cannot reach the database", () => {
    expect(isCalendarDate("2026-12-26")).toBe(true);
    expect(isCalendarDate("2028-02-29")).toBe(true);
    for (const bad of [
      "2026-02-31",
      "2026-13-01",
      "0000-01-01",
      "2026-1-1",
      "",
      undefined,
      ["x"],
    ]) {
      expect(isCalendarDate(bad)).toBe(false);
    }
  });

  it("falls back to the latest day allowed", () => {
    expect(dayParam("2026-02-31", "2026-12-26")).toBe("2026-12-26");
    expect(dayParam("2027-01-01", "2026-12-26")).toBe("2026-12-26");
    expect(dayParam("2026-12-01", "2026-12-26")).toBe("2026-12-01");
  });
});
