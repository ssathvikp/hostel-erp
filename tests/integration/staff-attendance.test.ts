import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { connectToDatabase } from "../support/db";
import { daysFromToday } from "../support/fees";
import { createUserFactory, type Client, type TestUser } from "../support/supabase";

/** Who came to work: staff mark it without ever seeing pay. */
const PERMISSION_DENIED = "42501";
const { createUser, createHostel, cleanup } = createUserFactory();
const sql = connectToDatabase();
let owner: TestUser;
let staff: TestUser;
let stranger: TestUser;
let hostelId: string;
let cook: string;
let cleaner: string;
let former: string;

const today = daysFromToday(0);

async function employ(name: string, joined: string, left: string | null = null) {
  const { data, error } = await owner.client
    .from("staff_records")
    .insert({
      hostel_id: hostelId,
      full_name: name,
      job: "cook",
      phone: "9876501234",
      monthly_salary: 1234500,
      notes: "Private note",
      joined_on: joined,
      left_on: left,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

beforeAll(async () => {
  owner = await createUser({ fullName: "Staff Owner" });
  stranger = await createUser();
  hostelId = (await createHostel(owner.id, { name: "Attendance PG" })).id;
  await createHostel(stranger.id);
  staff = await createUser({
    fullName: "Staff Warden",
    profile: { role: "staff", hostel_id: hostelId },
  });
  cook = await employ("Cook A", daysFromToday(-60));
  cleaner = await employ("Cleaner B", daysFromToday(-1));
  former = await employ("Former C", daysFromToday(-60), daysFromToday(-5));
});

afterAll(async () => {
  await cleanup();
  await sql.end();
});

const mark = (day: string, marks: Record<string, unknown>, client: Client = staff.client) =>
  client.rpc("mark_staff_attendance", {
    p_hostel_id: hostelId,
    p_day: day,
    p_marks: Object.fromEntries(
      Object.entries(marks).map(([id, value]) => [
        id,
        typeof value === "string" ? { status: value, note: null } : value,
      ]),
    ) as never,
  });

const sheet = async (day: string, client: Client = staff.client) => {
  const { data, error } = await client.rpc("staff_attendance_sheet", {
    p_hostel_id: hostelId,
    p_day: day,
  });
  expect(error).toBeNull();
  return data!;
};

const month = (client: Client, on = today) =>
  client.rpc("staff_attendance_month", { p_hostel_id: hostelId, p_month: on });

describe("the day's sheet", () => {
  it("has everyone employed that day, and nothing about pay or phone", async () => {
    expect((await sheet(today)).map((row) => row.full_name)).toEqual(["Cleaner B", "Cook A"]);
    expect((await sheet(daysFromToday(-10))).map((row) => row.full_name)).toEqual([
      "Cook A",
      "Former C",
    ]);
    const text = JSON.stringify(await sheet(today));
    for (const secret of ["1234500", "9876501234", "Private note"]) {
      expect(text).not.toContain(secret);
    }
    // The records themselves stay with the owner.
    expect((await staff.client.from("staff_records").select("id")).data).toEqual([]);
    expect((await staff.client.from("staff_attendance").select("day")).data).toEqual([]);
  });

  it("keeps who marked whom, and does not rename marks saved again", async () => {
    expect((await sheet(today)).every((row) => row.status === null)).toBe(true);
    const first = await mark(today, { [cook]: { status: "half_day", note: " Left at 2 " } });
    expect(first).toMatchObject({ error: null, data: 1 });
    await mark(
      today,
      { [cook]: { status: "half_day", note: "Left at 2" }, [cleaner]: "absent" },
      owner.client,
    );
    const rows = new Map((await sheet(today)).map((row) => [row.staff_record_id, row]));
    expect(rows.get(cook)).toMatchObject({
      status: "half_day",
      note: "Left at 2",
      marked_by_name: "Staff Warden",
    });
    expect(rows.get(cleaner)).toMatchObject({ status: "absent", marked_by_name: "Staff Owner" });
    await mark(today, { [cook]: "present" }, owner.client);
    expect((await sheet(today)).find((row) => row.staff_record_id === cook)).toMatchObject({
      status: "present",
      note: null,
      marked_by_name: "Staff Owner",
    });
  });
});

describe("marking", () => {
  it("is refused for future days, and for staff before yesterday", async () => {
    expect((await mark(daysFromToday(1), { [cook]: "present" }, owner.client)).error?.hint).toBe(
      "attendance_future",
    );
    expect((await mark(daysFromToday(-1), { [cook]: "present" })).error).toBeNull();
    expect((await mark(daysFromToday(-2), { [cook]: "present" })).error?.hint).toBe(
      "attendance_too_old",
    );
    expect((await mark(daysFromToday(-20), { [cook]: "leave" }, owner.client)).error).toBeNull();
  });

  it("refuses the whole sheet for one wrong person or mark", async () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ [cook]: "present", [randomUUID()]: "present" }, "attendance_person"],
      [{ [cook]: "present", [former]: "present" }, "attendance_person"],
      [{ [cook]: "present", nonsense: "present" }, "attendance_person"],
      [{ [cook]: "sleeping" }, "attendance_mark"],
      [{ [cook]: { status: "present", note: "x".repeat(201) } }, "attendance_mark"],
      [{}, "attendance_empty"],
    ];
    await mark(today, { [cook]: "week_off" });
    for (const [marks, hint] of cases) {
      expect((await mark(today, marks)).error?.hint, hint).toBe(hint);
    }
    expect((await sheet(today)).find((row) => row.staff_record_id === cook)?.status).toBe(
      "week_off",
    );
  });

  it("works when two people save at once", async () => {
    const results = await Promise.all([
      mark(today, { [cook]: "present", [cleaner]: "present" }),
      mark(today, { [cleaner]: "absent", [cook]: "absent" }, owner.client),
    ]);
    for (const { error } of results) expect(error).toBeNull();
    const statuses = (await sheet(today)).map((row) => row.status);
    // One save or the other, never half of each.
    expect(new Set(statuses).size).toBe(1);
  });
});

describe("the month", () => {
  it("is for the owner, and leaves out marks outside someone's dates", async () => {
    expect((await month(staff.client)).error?.code).toBe(PERMISSION_DENIED);
    await mark(today, { [cook]: "present", [cleaner]: "present" });
    await owner.client
      .from("staff_records")
      .update({ joined_on: daysFromToday(0) })
      .eq("id", cleaner);
    await owner.client
      .from("staff_records")
      .update({ joined_on: daysFromToday(1) })
      .eq("id", cook);
    const { data, error } = await month(owner.client);
    expect(error).toBeNull();
    expect(data!.find((row) => row.staff_record_id === cleaner)?.marks).toMatchObject({
      [today]: { status: "present" },
    });
    expect(data!.find((row) => row.staff_record_id === cook)?.marks ?? {}).not.toHaveProperty(
      today,
    );
    // Stored all the same, and counted again once the date is put right.
    await owner.client
      .from("staff_records")
      .update({ joined_on: daysFromToday(-60) })
      .eq("id", cook);
    const again = await month(owner.client);
    expect(again.data!.find((row) => row.staff_record_id === cook)?.marks).toHaveProperty(today);
  });
});

it("gives another hostel nothing, and nobody direct writes", async () => {
  const other = stranger.client;
  const calls = [
    mark(today, { [cook]: "absent" }, other),
    other.rpc("staff_attendance_sheet", { p_hostel_id: hostelId, p_day: today }),
    month(other),
    owner.client.from("staff_attendance").update({ status: "absent" }).eq("day", today),
  ];
  for (const { error } of await Promise.all(calls)) expect(error?.code).toBe(PERMISSION_DENIED);
  expect((await other.from("staff_attendance").select("day")).data).toEqual([]);
});

it("is in the owner's export", async () => {
  const { data } = await owner.client.rpc("export_hostel_data", { p_hostel_id: hostelId });
  const dump = data as unknown as Record<string, unknown[]>;
  expect(dump.staff_attendance.length).toBeGreaterThan(0);
  expect(
    await sql`select 1 from public.staff_attendance where hostel_id = ${hostelId}`,
  ).toHaveLength(dump.staff_attendance.length);
});
