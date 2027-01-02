import { describe, expect, it } from "vitest";

import { usernameIsCurrent, usernameName } from "@/features/resident-accounts/username";

describe("the name part of a username", () => {
  it.each([
    ["Arjun Nair", "arjun-nair"],
    ["  Meera  ", "meera"],
    // Middle names and initials are left out.
    ["K. Venkata Sai Reddy", "venkata-reddy"],
    ["José D'Souza", "jose-dsouza"],
    // Too long together: the first name alone.
    ["Lakshminarayanan Balasubramanian", "lakshminarayanan"],
    ["Balasubramaniyan-Lakshminarayanan", "balasubramaniyanlakshmin"],
    ["R K", "r-k"],
    ["李小龙", "resident"],
  ])("%s", (name, expected) => {
    expect(usernameName(name)).toBe(expected);
  });

  it.each([
    ["अर्जुन नायर", "arjun-nayar"],
    ["कृष्ण", "krishna"],
    ["प्रिया शर्मा", "priya-sharma"],
    ["రాము", "ramu"],
    ["వెంకట రెడ్డి", "venkata-reddi"],
    ["கார்த்திக்", "karthik"],
    ["செல்வி", "selvi"],
    ["ಮಂಜುನಾಥ", "manjunatha"],
    ["അനിൽ", "anil"],
    ["সুমন", "suman"],
  ])("reads %s", (name, expected) => {
    expect(usernameName(name)).toBe(expected);
  });

  it("is always something the database accepts", () => {
    for (const name of [
      "ரவி குமார்",
      "ਗੁਰਪ੍ਰੀਤ ਸਿੰਘ",
      "ପ୍ରିୟା",
      "ખુશી પટેલ",
      "--",
      "محمد",
      "A.B.C",
    ]) {
      expect(usernameName(name), name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(usernameName(name).length).toBeLessThanOrEqual(24);
    }
  });
});

it("knows when a username no longer says their room and bed", () => {
  expect(usernameIsCurrent("arjun-nair-103-a", "Arjun Nair", "103", "103-A")).toBe(true);
  expect(usernameIsCurrent("arjun-nair-103-a-2", "Arjun Nair", "103", "A")).toBe(true);
  expect(usernameIsCurrent("arjun-nair-a103-a", "Arjun Nair", "A-103", "A-103-A")).toBe(true);
  expect(usernameIsCurrent("arjun-nair-103-a", "Arjun Nair", "104", "A")).toBe(false);
  expect(usernameIsCurrent("arjun-nair-103-a", "Arjun Menon", "103", "A")).toBe(false);
});
