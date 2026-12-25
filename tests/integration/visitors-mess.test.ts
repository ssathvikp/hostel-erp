import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { isoWeekday } from "@/lib/days";

import { daysFromToday, feeFixtures, monthStart } from "../support/fees";
import { createUserFactory, type TestUser } from "../support/supabase";

/** EP-12: the gate register, the weekly menu with head counts, and the roll call. */
const PERMISSION_DENIED = "42501";
const { admin, createUser, createHostel, cleanup } = createUserFactory();
let owner: TestUser;
let staff: TestUser;
let stranger: TestUser;
let hostelId: string;
let asha: string;
let binu: string;
const fees = feeFixtures(admin, () => owner);
const today = daysFromToday(0);
const tomorrow = daysFromToday(1);

afterAll(cleanup);

beforeAll(async () => {
  owner = await createUser({ fullName: "Mess Owner" });
  stranger = await createUser();
  hostelId = (await createHostel(owner.id)).id;
  await createHostel(stranger.id);
  staff = await createUser({ fullName: "Warden", profile: { role: "staff", hostel_id: hostelId } });
  asha = await fees.resident(hostelId, { full_name: "Asha" });
  binu = await fees.resident(hostelId, { full_name: "Binu" });
  for (const id of [asha, binu]) {
    await fees.stay(hostelId, id, await fees.bed(hostelId), monthStart(-1));
  }
  // Registered, but with no bed: never counted.
  await fees.resident(hostelId, { full_name: "Chitra" });
});

describe("visitors", () => {
  const arrive = (user: TestUser, row: Record<string, unknown> = {}) =>
    user.client
      .from("visitors")
      .insert({
        hostel_id: hostelId,
        full_name: "Uncle",
        phone: "9876543210",
        purpose: "family",
        resident_id: asha,
        ...row,
      })
      .select("id, recorded_by_name, left_at")
      .single();

  it("are signed in and out by members only, and leave once", async () => {
    expect((await arrive(stranger, { resident_id: null })).error?.code).toBe(PERMISSION_DENIED);
    const { data } = await arrive(staff);
    expect(data).toMatchObject({ recorded_by_name: "Warden", left_at: null });
    const leave = async () =>
      (
        await staff.client
          .from("visitors")
          .update({ left_at: "2030-01-01T00:00:00Z" })
          .eq("id", data!.id)
          .select("left_at")
          .single()
      ).data!.left_at!;
    const first = await leave();
    // The database's own clock, whatever the caller sent.
    expect(Math.abs(Date.parse(first) - Date.now())).toBeLessThan(120_000);
    expect(await leave()).toBe(first);
  });

  it("cannot be rewritten or visit another hostel's resident", async () => {
    const renamed = await staff.client
      .from("visitors")
      .update({ full_name: "Someone else" })
      .eq("hostel_id", hostelId);
    expect(renamed.error?.code).toBe(PERMISSION_DENIED);
    const { data: other } = await admin
      .from("hostels")
      .select("id")
      .eq("owner_id", stranger.id)
      .single();
    const elsewhere = await fees.resident(other!.id);
    expect((await arrive(staff, { resident_id: elsewhere })).error?.code).toBe("23503");
  });
});

describe("meals", () => {
  const menu = (user: TestUser, items: { weekday: number; meal: string; items: string }[]) =>
    user.client.rpc("save_meal_menu", { p_hostel_id: hostelId, p_items: items });
  const counts = async (day: string) =>
    (await staff.client.rpc("meal_counts", { p_hostel_id: hostelId, p_day: day })).data!;
  const mark = (user: TestUser, day: string, ate: string[]) =>
    user.client.rpc("mark_meal", {
      p_hostel_id: hostelId,
      p_day: day,
      p_meal: "dinner",
      p_ate: ate,
    });

  it("save the whole week at once, for members only", async () => {
    const week = [today, tomorrow].map((day) => ({
      weekday: isoWeekday(day),
      meal: "dinner",
      items: "Rice and dal",
    }));
    expect((await menu(stranger, week)).error?.code).toBe(PERMISSION_DENIED);
    expect(
      (await menu(staff, [...week, { weekday: isoWeekday(today), meal: "lunch", items: "Roti" }]))
        .error,
    ).toBeNull();
    expect((await menu(staff, week)).error).toBeNull();
    const { data } = await owner.client.from("meal_menus").select("meal").eq("hostel_id", hostelId);
    expect(data).toEqual([{ meal: "dinner" }, { meal: "dinner" }]);
  });

  it("count everyone with a bed except who skips from their own page", async () => {
    expect((await counts(tomorrow))[0]).toMatchObject({ meal: "dinner", expected: 2, skipping: 0 });
    const { data: token } = await staff.client.rpc("resident_link", { p_resident_id: asha });
    const skip = (day: string, value: boolean) =>
      admin.rpc("resident_home_meal", {
        p_token: token!,
        p_day: day,
        p_meal: "dinner",
        p_skip: value,
      });
    expect((await skip(tomorrow, true)).error).toBeNull();
    expect((await counts(tomorrow))[0]).toMatchObject({ expected: 1, skipping: 1 });
    const { data: home } = await admin.rpc("resident_home", { p_token: token! });
    expect(home).toMatchObject({ skipping: [{ day: tomorrow, meal: "dinner" }] });
    expect((await skip(tomorrow, false)).error).toBeNull();
    expect((await counts(tomorrow))[0]).toMatchObject({ expected: 2, skipping: 0 });
    // Today's food is already being cooked, and no meal is served 15 days out.
    expect((await skip(today, true)).error?.hint).toBe("meal_closed");
    expect((await skip(daysFromToday(15), true)).error?.hint).toBe("meal_closed");
  });

  it("record who ate, never before the day", async () => {
    expect((await mark(staff, tomorrow, [asha])).error?.hint).toBe("meal_future");
    expect((await mark(stranger, today, [asha])).error?.code).toBe(PERMISSION_DENIED);
    expect((await mark(staff, today, [asha])).data).toBe(1);
    expect((await counts(today))[0]).toMatchObject({ ate: 1, missed: 1 });
    const { data: sheet } = await staff.client.rpc("meal_sheet", {
      p_hostel_id: hostelId,
      p_day: today,
      p_meal: "dinner",
    });
    expect(sheet?.map((row) => [row.full_name, row.status])).toEqual([
      ["Asha", "ate"],
      ["Binu", "missed"],
    ]);
  });
});

describe("night roll call", () => {
  it("is taken by members, corrected later, and never for a coming night", async () => {
    const mark = (user: TestUser, night: string, marks: Record<string, string>) =>
      user.client.rpc("mark_night", { p_hostel_id: hostelId, p_night: night, p_marks: marks });
    expect((await mark(staff, tomorrow, { [asha]: "present" })).error?.hint).toBe("night_future");
    expect((await mark(stranger, today, { [asha]: "present" })).error?.code).toBe(
      PERMISSION_DENIED,
    );
    expect((await mark(staff, today, { [asha]: "present", [binu]: "absent" })).data).toBe(2);
    expect((await mark(staff, today, { [binu]: "leave" })).data).toBe(1);
    const { data } = await owner.client.rpc("night_sheet", {
      p_hostel_id: hostelId,
      p_night: today,
    });
    expect(data?.map((row) => row.status)).toEqual(["present", "leave"]);
    expect(
      (await stranger.client.rpc("night_sheet", { p_hostel_id: hostelId, p_night: today })).data,
    ).toEqual([]);
  });
});
