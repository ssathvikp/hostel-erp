import { describe, expect, it } from "vitest";

import { isConfirmed } from "@/features/complaints/options";

describe("isConfirmed", () => {
  const fixed = "2027-01-01T10:00:00+00:00";
  const answered = "2027-01-01T11:00:00+00:00";
  const again = "2027-01-02T10:00:00+00:00";

  it.each([
    ["closed after the answer", "closed", fixed, answered, true],
    ["brought back", "reopened", null, answered, false],
    ["finished again without a new answer", "resolved", again, answered, false],
    ["never answered", "resolved", fixed, null, false],
  ] as const)("%s", (_, status, resolvedAt, confirmedAt, expected) => {
    expect(isConfirmed({ status, resolvedAt, confirmedAt })).toBe(expected);
  });
});
