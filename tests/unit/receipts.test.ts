import { describe, expect, it } from "vitest";

import { financialYear, paymentYears, type HomePayment } from "@/features/resident-home/receipts";

const payment = (paid_at: string, amount: number) => ({ paid_at, amount }) as HomePayment;

describe("receipts by financial year", () => {
  it("starts the year on 1 April", () => {
    expect(financialYear("2026-03-31")).toBe(2025);
    expect(financialYear("2026-04-01")).toBe(2026);
    expect(financialYear("2027-01-15")).toBe(2026);
  });

  it("groups and adds payments up, newest year first", () => {
    const years = paymentYears([
      payment("2026-03-31", 100),
      payment("2026-04-01", 200),
      payment("2027-03-31", 300),
    ]);
    expect(years).toMatchObject([
      { start: 2026, label: "2026-27", total: 500 },
      { start: 2025, label: "2025-26", total: 100 },
    ]);
    expect(paymentYears([payment("2099-05-01", 1)])[0].label).toBe("2099-00");
    expect(paymentYears([])).toEqual([]);
  });
});
