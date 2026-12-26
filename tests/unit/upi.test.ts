import { describe, expect, it } from "vitest";

import { upiAmount, upiLink, upiNote } from "@/features/upi/link";
import { upiId, upiReference } from "@/features/upi/schemas";

describe("UPI payment link", () => {
  it("writes the fields every UPI app reads, and no merchant ones", () => {
    expect(
      upiLink({
        vpa: "sunrise@okaxis",
        name: "Sunrise PG & Co",
        amountPaise: 800000,
        note: "Rent room 101 bed A",
      }),
    ).toBe(
      "upi://pay?pa=sunrise%40okaxis&pn=Sunrise%20PG%20%26%20Co&am=8000.00&cu=INR&tn=Rent%20room%20101%20bed%20A",
    );
  });

  it("turns paise into rupees exactly", () => {
    expect([1, 100, 1005, 850050, 100000000].map(upiAmount)).toEqual([
      "0.01",
      "1.00",
      "10.05",
      "8500.50",
      "1000000.00",
    ]);
  });

  it("keeps only plain characters in the note, 50 at most", () => {
    expect(upiNote("Rent: room A-1/2 (bed ₹B)")).toBe("Rent room A 1 2 bed B");
    expect(upiNote("x".repeat(80))).toHaveLength(50);
  });
});

describe("UPI fields", () => {
  it("accepts real UPI IDs in lower case and refuses the rest", () => {
    expect(upiId.parse(" Sunrise.PG-1@OkAxis ")).toBe("sunrise.pg-1@okaxis");
    for (const bad of ["", "sunrise", "a@okaxis", "sun rise@okaxis", "me@example.com", "x@1bank"]) {
      expect(upiId.safeParse(bad).success, bad).toBe(false);
    }
  });

  it("reads a reference with spaces and refuses anything but 12 digits", () => {
    expect(upiReference.parse("4123 4567 8901")).toBe("412345678901");
    for (const bad of ["", "12345", "4123456789012", "41234567890a"]) {
      expect(upiReference.safeParse(bad).success, bad).toBe(false);
    }
  });
});
