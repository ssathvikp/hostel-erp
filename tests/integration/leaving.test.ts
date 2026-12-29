import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { todayIst } from "@/lib/validation";

import { connectToDatabase } from "../support/db";
import { daysFromToday, feeFixtures, monthStart } from "../support/fees";
import { anonClient, createUserFactory, type Client, type TestUser } from "../support/supabase";

/** Leaving notices, and the receipts on a resident's own page. */
const { admin, createUser, createHostel, cleanup } = createUserFactory();
const sql = connectToDatabase();
let owner: TestUser;
let staff: TestUser;
let stranger: TestUser;
let hostelId: string;
const fees = feeFixtures(admin, () => owner);

beforeAll(async () => {
  owner = await createUser({ fullName: "Leaving Owner" });
  stranger = await createUser();
  hostelId = (await createHostel(owner.id, { name: "Leaving PG" })).id;
  await createHostel(stranger.id);
  staff = await createUser({
    fullName: "Leaving Warden",
    profile: { role: "staff", hostel_id: hostelId },
  });
});

afterAll(async () => {
  await cleanup();
  await sql.end();
});

async function resident() {
  const residentId = await fees.resident(hostelId);
  const allocationId = await fees.stay(
    hostelId,
    residentId,
    await fees.bed(hostelId),
    monthStart(-1),
  );
  const { data } = await staff.client.rpc("resident_link", { p_resident_id: residentId });
  return { residentId, allocationId, token: data as string };
}

const leave = (token: string, day: string, note = "") =>
  admin.rpc("resident_home_leave", { p_token: token, p_leave_on: day, p_note: note });
const stay = (token: string) => admin.rpc("resident_home_stay", { p_token: token });
const set = (client: Client, residentId: string, day: string) =>
  client.rpc("set_leaving", { p_resident_id: residentId, p_leave_on: day });
const confirm = (client: Client, noticeId: string) =>
  client.rpc("confirm_leaving", { p_notice_id: noticeId });
const cancel = (client: Client, residentId: string) =>
  client.rpc("cancel_leaving", { p_resident_id: residentId });
const open = async (client: Client, residentId: string) =>
  (
    await client
      .from("leaving_notices")
      .select("*")
      .eq("resident_id", residentId)
      .is("ended_at", null)
  ).data;
const statusOf = async (residentId: string) =>
  (await admin.from("residents").select("status").eq("id", residentId).single()).data!.status;
const onPage = async (token: string) =>
  ((await admin.rpc("resident_home", { p_token: token })).data as { leaving: unknown }).leaving;

describe("a resident who is leaving", () => {
  it("tells the hostel, changes the day, and the office confirms it", async () => {
    const { residentId, token } = await resident();
    expect(await onPage(token)).toBeNull();
    expect((await leave(token, daysFromToday(20), " New job ")).data).toBe(hostelId);
    expect((await leave(token, daysFromToday(30), "New job")).error).toBeNull();
    expect(await open(staff.client, residentId)).toMatchObject([
      { leave_on: daysFromToday(30), note: "New job", told_by: "resident", confirmed_at: null },
    ]);
    // Nothing changes on their record until someone at the hostel agrees.
    expect(await statusOf(residentId)).toBe("active");

    expect((await set(staff.client, residentId, daysFromToday(30))).error).toBeNull();
    expect(await statusOf(residentId)).toBe("notice");
    expect(await open(owner.client, residentId)).toMatchObject([
      { told_by: "resident", confirmed_by_name: "Leaving Warden" },
    ]);
    expect(await onPage(token)).toMatchObject({ leave_on: daysFromToday(30), confirmed: true });

    // The bed may be promised to someone now.
    expect((await leave(token, daysFromToday(40))).error?.hint).toBe("leave_confirmed");
    expect((await stay(token)).error?.hint).toBe("leave_confirmed");
  });

  it("is confirmed for the day they last gave, not one the office saw earlier", async () => {
    const { residentId, token } = await resident();
    await leave(token, daysFromToday(20));
    const [{ id: seen }] = (await open(staff.client, residentId))!;
    await leave(token, daysFromToday(30));
    expect((await confirm(staff.client, seen)).error?.hint).toBe("leave_changed");
    expect(await onPage(token)).toMatchObject({ leave_on: daysFromToday(30), confirmed: false });

    const [{ id: latest }] = (await open(staff.client, residentId))!;
    expect((await confirm(stranger.client, latest)).error?.hint).toBe("resident_not_found");
    expect((await confirm(anonClient(), latest)).error?.code).toBe("42501");
    const { data, error } = await confirm(staff.client, latest);
    expect(error).toBeNull();
    expect(data).toBe(residentId);
    expect(await onPage(token)).toMatchObject({ leave_on: daysFromToday(30), confirmed: true });
    expect(await statusOf(residentId)).toBe("notice");

    await cancel(staff.client, residentId);
    expect((await confirm(staff.client, latest)).error?.hint).toBe("leave_changed");
  });

  it("can stay after all, before the hostel confirms or when staff say so", async () => {
    const { residentId, token } = await resident();
    await leave(token, daysFromToday(10));
    expect((await stay(token)).error).toBeNull();
    expect(await onPage(token)).toBeNull();

    // Told in person: staff record it, change it, then undo it.
    expect((await set(staff.client, residentId, daysFromToday(10))).error).toBeNull();
    expect((await set(staff.client, residentId, daysFromToday(12))).error).toBeNull();
    expect(await open(staff.client, residentId)).toMatchObject([
      { leave_on: daysFromToday(12), told_by: "hostel", confirmed_by_name: "Leaving Warden" },
    ]);
    expect((await cancel(staff.client, residentId)).error).toBeNull();
    expect(await statusOf(residentId)).toBe("active");
    expect(await open(staff.client, residentId)).toEqual([]);
  });

  it("must choose a sensible day, and cannot flood the office", async () => {
    const { token } = await resident();
    for (const day of [daysFromToday(-1), daysFromToday(366)]) {
      expect((await leave(token, day)).error?.hint, day).toBe("leave_day");
    }
    expect((await leave(token, todayIst(), "x".repeat(501))).error?.hint).toBe("leave_note");
    for (let i = 0; i < 5; i++) {
      expect((await leave(token, daysFromToday(i))).error).toBeNull();
    }
    expect((await leave(token, daysFromToday(9))).error?.hint).toBe("leave_limit");
    expect((await leave("0".repeat(48), todayIst())).error?.hint).toBe("resident_link");
  });

  it("is seen and handled only by their own hostel", async () => {
    const { residentId, token } = await resident();
    await leave(token, daysFromToday(5));
    expect(await open(stranger.client, residentId)).toEqual([]);
    for (const attempt of [
      set(stranger.client, residentId, daysFromToday(5)),
      cancel(stranger.client, residentId),
    ]) {
      expect((await attempt).error?.hint).toBe("resident_not_found");
    }
    const anon = anonClient();
    expect((await set(anon, residentId, daysFromToday(5))).error?.code).toBe("42501");
    for (const client of [anon, staff.client]) {
      const direct = await client.rpc("resident_home_leave", {
        p_token: token,
        p_leave_on: daysFromToday(5),
        p_note: "",
      });
      expect(direct.error?.code).toBe("42501");
      const receipts = await client.rpc("resident_home_receipts", { p_token: token });
      expect(receipts.error?.code).toBe("42501");
    }
    const write = await staff.client
      .from("leaving_notices")
      .update({ leave_on: daysFromToday(1) })
      .eq("resident_id", residentId);
    expect(write.error?.code).toBe("42501");
  });

  it("finishes the notice when they leave the bed, but not when they change beds", async () => {
    const { residentId, allocationId, token } = await resident();
    await leave(token, daysFromToday(0));
    await set(staff.client, residentId, daysFromToday(0));
    const moved = await staff.client.rpc("transfer_allocation", {
      p_allocation_id: allocationId,
      p_new_bed_id: await fees.bed(hostelId),
      p_move_date: todayIst(),
    });
    expect(moved.error).toBeNull();
    expect(await open(staff.client, residentId)).toHaveLength(1);

    const other = await resident();
    await set(staff.client, other.residentId, daysFromToday(0));
    const left = await staff.client.rpc("vacate_allocation", {
      p_allocation_id: other.allocationId,
      p_move_out_date: todayIst(),
      p_reason: "moved_out",
      p_mark_vacated: true,
    });
    expect(left.error).toBeNull();
    expect(await statusOf(other.residentId)).toBe("vacated");
    expect(await open(staff.client, other.residentId)).toEqual([]);
    expect((await set(staff.client, other.residentId, daysFromToday(3))).error?.hint).toBe(
      "leave_no_bed",
    );
  });

  it("is part of the export, and gone after erasure", async () => {
    const { residentId, allocationId, token } = await resident();
    await leave(token, daysFromToday(0), "Family illness");
    const exported = await owner.client.rpc("export_hostel_data", { p_hostel_id: hostelId });
    expect(JSON.stringify(exported.data)).toContain("Family illness");
    await staff.client.rpc("vacate_allocation", {
      p_allocation_id: allocationId,
      p_move_out_date: todayIst(),
      p_reason: "moved_out",
      p_mark_vacated: true,
    });
    const erased = await owner.client.rpc("erase_resident", {
      p_resident_id: residentId,
      p_reason: "They asked",
    });
    expect(erased.error).toBeNull();
    const [{ n }] = await sql<{ n: number }[]>`
      select count(*)::int as n from public.leaving_notices where resident_id = ${residentId}`;
    expect(n).toBe(0);
  });
});

describe("receipts on the resident's page", () => {
  it("lists only this resident's money that has arrived", async () => {
    const residentId = await fees.billedResident(hostelId);
    const other = await fees.billedResident(hostelId);
    await fees.generate(hostelId, monthStart(-1));
    const { data: token } = await staff.client.rpc("resident_link", { p_resident_id: residentId });
    const invoice = (await fees.invoiceFor(residentId, monthStart(-1)))!;
    const theirs = (await fees.invoiceFor(other, monthStart(-1)))!;
    const pay = async (invoiceId: string, amount: number, extra: object = {}) => {
      const { data, error } = await owner.client
        .from("payments")
        .insert({
          hostel_id: hostelId,
          invoice_id: invoiceId,
          amount,
          paid_at: todayIst(),
          mode: "cash",
          ...extra,
        })
        .select("id, number")
        .single();
      expect(error).toBeNull();
      return data!;
    };
    const kept = await pay(invoice.id, 200000);
    const voided = await pay(invoice.id, 100000);
    const undone = await owner.client
      .from("payments")
      .update({ void_reason: "Typed twice" })
      .eq("id", voided.id);
    expect(undone.error).toBeNull();
    await pay(invoice.id, 300000, { mode: "cheque", reference: "123456", cheque_bank: "SBI" });
    await pay(theirs.id, 400000);

    const { data, error } = await admin.rpc("resident_home_receipts", { p_token: token! });
    expect(error).toBeNull();
    expect(data).toMatchObject({
      hostel: { name: "Leaving PG" },
      payments: [
        { id: kept.id, number: kept.number, amount: 200000, invoice_number: invoice.number },
      ],
    });
    const wrong = await admin.rpc("resident_home_receipts", { p_token: "0".repeat(48) });
    expect(wrong.data).toBeNull();
  });
});
