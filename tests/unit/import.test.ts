import { describe, expect, it } from "vitest";

import { normaliseDate, readResidents, readRooms, RESIDENT_COLUMNS } from "@/features/import/rows";
import { branchCsv, totalOf, type BranchRow } from "@/features/reports/branches";
import { parseCsv, toCsv } from "@/lib/csv";
import { addDays, dayParam, isoWeekday } from "@/lib/days";
import { messageState } from "@/features/messages/options";

describe("CSV files", () => {
  it("reads quotes, commas, line breaks, a byte-order mark and Windows line ends", () => {
    expect(parseCsv('\uFEFFa,b\r\n"1, MG Road","say ""hi"""\r\n\r\n"two\nlines",x')).toEqual([
      { line: 1, cells: ["a", "b"] },
      { line: 2, cells: ["1, MG Road", 'say "hi"'] },
      { line: 4, cells: ["two\nlines", "x"] },
    ]);
    expect(parseCsv('a\n"never closed')).toBeNull();
    expect(parseCsv("")).toEqual([]);
  });

  it("writes cells a spreadsheet will not run as formulas", () => {
    expect(toCsv([["=1+1", "-250.00", "a,b", '"']])).toBe('\'=1+1,-250.00,"a,b",""""\r\n');
  });
});

describe("importing rooms", () => {
  it("works out the sharing type from the number of beds", () => {
    expect(readRooms("Room number,Floor,Beds\n101,1,2\na2,0,6\n")).toEqual({
      ok: true,
      rows: [
        { line: 2, room_number: "101", floor: 1, capacity: 2, sharing_type: "double" },
        { line: 3, room_number: "A2", floor: 0, capacity: 6, sharing_type: "four_plus" },
      ],
    });
  });

  it("names every bad line and every missing or unknown column", () => {
    const bad = readRooms("room_number,floor,beds\n101,one,2\n102,1,99\n103,1,1");
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errors).toHaveLength(2);
      expect(bad.errors[0]).toMatch(/^Line 2: /);
      expect(bad.errors[1]).toMatch(/^Line 3: /);
    }
    expect(readRooms("room_number,floor\n1,1")).toMatchObject({
      errors: ["The first line has no column named: beds."],
    });
    expect(readRooms("room_number,floor,beds,colour\n1,1,1,red")).toMatchObject({
      errors: ["These columns are not in the template: colour."],
    });
    expect(readRooms("room_number,floor,beds")).toMatchObject({ ok: false });
  });
});

describe("importing residents", () => {
  const row = (overrides: Record<string, string> = {}) => {
    const values: Record<string, string> = {
      full_name: "Asha Rao",
      phone: "+91 98765 43210",
      gender: "Female",
      dob: "15/08/2003",
      permanent_address: "12, Example Street",
      joining_date: "1-6-2026",
      ...overrides,
    };
    const columns = [...new Set([...RESIDENT_COLUMNS, ...Object.keys(overrides)])];
    return toCsv([columns, columns.map((name) => values[name] ?? "")]);
  };

  it("accepts what people type in a spreadsheet", () => {
    const result = readResidents(row({ room_number: "101", rent: "8500" }));
    expect(result).toMatchObject({
      ok: true,
      rows: [
        {
          line: 2,
          phone: "9876543210",
          gender: "female",
          dob: "2003-08-15",
          id_proof_type: null,
          id_proof_number: null,
          joining_date: "2026-06-01",
          room_number: "101",
          bed: null,
          rent: 850000,
        },
      ],
    });
  });

  it("still takes files with ID proof columns, filled in or empty", () => {
    const idProof = (id_proof_type: string, id_proof_number: string) =>
      readResidents(row({ id_proof_type, id_proof_number }));
    expect(idProof("Driving licence", "KA01 2020 0012345")).toMatchObject({
      ok: true,
      rows: [{ id_proof_type: "driving_licence", id_proof_number: "KA0120200012345" }],
    });
    expect(idProof("", "")).toMatchObject({ ok: true, rows: [{ id_proof_type: null }] });
    expect(idProof("PAN", "1234")).toMatchObject({
      errors: ["Line 2: ID proof number does not match the chosen document"],
    });
    expect(idProof("PAN", "").ok).toBe(false);
  });

  it("refuses a bed without a room and a bad phone number, together", () => {
    const result = readResidents(row({ phone: "12", bed: "101-A" }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain("Give the room number too");
    }
  });

  it("leaves dates it does not recognise for validation to refuse", () => {
    expect(normaliseDate("5/1/2026")).toBe("2026-01-05");
    expect(normaliseDate("2026-01-05")).toBe("2026-01-05");
    expect(normaliseDate("Jan 5")).toBe("Jan 5");
    expect(readResidents(row({ dob: "31/02/2003" })).ok).toBe(false);
  });
});

describe("days", () => {
  it("steps over month ends and names ISO weekdays", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(isoWeekday("2026-12-27")).toBe(7);
    expect(isoWeekday("2026-12-28")).toBe(1);
  });

  it("falls back to the latest day for anything else in the URL", () => {
    expect(dayParam("2026-12-01", "2026-12-24")).toBe("2026-12-01");
    for (const value of ["2026-12-25", "2026-02-30", "x", undefined, ["2026-12-01"]]) {
      expect(dayParam(value, "2026-12-24")).toBe("2026-12-24");
    }
  });
});

describe("reports across hostels", () => {
  const row = (name: string, collected: number): BranchRow => ({
    hostel_id: name,
    hostel_name: name,
    total_beds: 10,
    occupied_beds: 8,
    vacant_beds: 2,
    billed: 100,
    collected,
    outstanding: 0,
    overdue: 0,
    spent: 5000,
    open_complaints: 1,
    overdue_complaints: 0,
  });

  it("adds hostels up and writes rupees", () => {
    const rows = [row("A", 20000), row("B", 1000)];
    expect(totalOf(rows)).toMatchObject({ total_beds: 20, collected: 21000, spent: 10000 });
    expect(branchCsv(rows).split("\r\n")[2]).toBe("B,10,8,1.00,10.00,0.00,0.00,50.00,-40.00,1,0");
  });
});

describe("message log", () => {
  it("says what became of a message", () => {
    const now = new Date("2026-12-24T00:00:00Z");
    const base = {
      sent_at: null,
      cancelled_at: null,
      expires_at: "2026-12-25T00:00:00Z",
      attempts: 0,
    };
    expect(messageState(base, now)).toBe("waiting");
    expect(messageState({ ...base, attempts: 5 }, now)).toBe("failed");
    expect(messageState({ ...base, expires_at: "2026-12-23T00:00:00Z" }, now)).toBe("expired");
    expect(messageState({ ...base, cancelled_at: "x" }, now)).toBe("cancelled");
    expect(messageState({ ...base, sent_at: "x", attempts: 5 }, now)).toBe("sent");
  });
});
