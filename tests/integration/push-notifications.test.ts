import { randomBytes } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { connectToDatabase } from "../support/db";
import { daysFromToday, feeFixtures, monthStart } from "../support/fees";
import { anonClient, createUserFactory, type TestUser } from "../support/supabase";

/**
 * Who a notification reaches. It must stop when a link is replaced, a stay
 * ends or someone signs out, and must never carry a new link to an old holder.
 */
const { admin, createUser, createHostel, cleanup } = createUserFactory();
const sql = connectToDatabase();
let owner: TestUser;
let staff: TestUser;
let stranger: TestUser;
let hostelId: string;
let otherHostelId: string;
const fees = feeFixtures(admin, () => owner);

beforeAll(async () => {
  owner = await createUser();
  stranger = await createUser();
  hostelId = (await createHostel(owner.id, { name: "Push PG" })).id;
  otherHostelId = (await createHostel(stranger.id)).id;
  staff = await createUser({ profile: { role: "staff", hostel_id: hostelId } });
});

beforeEach(async () => {
  await sql`delete from private.push_subscriptions`;
  await sql`delete from private.push_reminder_days`;
});

afterAll(async () => {
  await sql`delete from private.push_reminder_days`;
  await cleanup();
  await sql.end();
});

const phone = () => ({
  p_endpoint: `https://fcm.googleapis.com/fcm/send/${randomBytes(12).toString("hex")}`,
  p_p256dh: randomBytes(65).toString("base64url"),
  p_auth: randomBytes(16).toString("base64url"),
});

async function resident() {
  const residentId = await fees.resident(hostelId);
  const allocationId = await fees.stay(
    hostelId,
    residentId,
    await fees.bed(hostelId),
    monthStart(-1),
  );
  const { data } = await owner.client.rpc("resident_link", { p_resident_id: residentId });
  return { residentId, allocationId, token: data as string };
}

const turnOn = (token: string, device = phone(), language = "te") =>
  admin.rpc("resident_home_push_on", { p_token: token, ...device, p_language: language });
const residents = async (residentId?: string, hostel = hostelId) => {
  const { data, error } = await admin.rpc("push_residents", {
    p_hostel_id: hostel,
    p_resident_id: residentId,
  });
  expect(error).toBeNull();
  return data!;
};
const members = async (ownerOnly = false, hostel = hostelId) =>
  (await admin.rpc("push_members", { p_hostel_id: hostel, p_owner_only: ownerOnly })).data!;

describe("a resident's phone", () => {
  it("is reached for their own hostel, one at a time or together", async () => {
    const [first, second] = [await resident(), await resident()];
    const device = phone();
    expect((await turnOn(first.token, device)).error).toBeNull();
    expect((await turnOn(second.token)).error).toBeNull();

    expect(await residents()).toHaveLength(2);
    expect(await residents(first.residentId)).toEqual([
      expect.objectContaining({
        endpoint: device.p_endpoint,
        language: "te",
        hostel_name: "Push PG",
        token: first.token,
      }),
    ]);
    expect(await residents(undefined, otherHostelId)).toEqual([]);
    expect(await residents(first.residentId, otherHostelId)).toEqual([]);

    const isOn = async (token: string) =>
      (
        await admin.rpc("resident_home_push_is_on", {
          p_token: token,
          p_endpoint: device.p_endpoint,
        })
      ).data;
    expect(await isOn(first.token)).toBe(true);
    expect(await isOn(second.token)).toBe(false);

    // Another resident cannot turn it off.
    await admin.rpc("resident_home_push_off", {
      p_token: second.token,
      p_endpoint: device.p_endpoint,
    });
    expect(await residents(first.residentId)).toHaveLength(1);
    await admin.rpc("resident_home_push_off", {
      p_token: first.token,
      p_endpoint: device.p_endpoint,
    });
    expect(await residents(first.residentId)).toEqual([]);
  });

  it("is not reached once its link is replaced, so it never learns the new one", async () => {
    const me = await resident();
    await turnOn(me.token);
    const { data: fresh } = await owner.client.rpc("resident_link", {
      p_resident_id: me.residentId,
      p_regenerate: true,
    });
    expect(fresh).not.toBe(me.token);
    expect(await residents(me.residentId)).toEqual([]);
    expect((await turnOn(me.token)).error?.hint).toBe("resident_link");
  });

  it("is not reached after the stay ends", async () => {
    const me = await resident();
    await turnOn(me.token);
    const { error } = await owner.client.rpc("vacate_allocation", {
      p_allocation_id: me.allocationId,
      p_move_out_date: daysFromToday(0),
      p_reason: "moved_out",
      p_mark_vacated: true,
    });
    expect(error).toBeNull();
    expect(await residents(me.residentId)).toEqual([]);
  });

  it("belongs to whoever turned it on last, and five phones are kept", async () => {
    const [first, second] = [await resident(), await resident()];
    const shared = phone();
    await turnOn(first.token, shared);
    await turnOn(second.token, shared);
    expect(await residents(first.residentId)).toEqual([]);
    expect(await residents(second.residentId)).toHaveLength(1);

    for (let i = 0; i < 6; i++) await turnOn(first.token);
    expect(await residents(first.residentId)).toHaveLength(5);
  });
});

describe("the owner's and the staff's phones", () => {
  it("are reached for their hostel, and a private message reaches the owner alone", async () => {
    for (const person of [owner, staff, stranger]) {
      expect((await person.client.rpc("push_on", phone())).error).toBeNull();
    }
    expect(await members()).toHaveLength(2);
    expect(await members(true)).toHaveLength(1);
    expect(await members(false, otherHostelId)).toHaveLength(1);

    await sql`update public.profiles set disabled_at = now() where id = ${staff.id}`;
    expect(await members()).toHaveLength(1);
    await sql`update public.profiles set disabled_at = null where id = ${staff.id}`;
  });

  it("stop with the sign-in they were turned on in", async () => {
    const device = phone();
    await owner.client.rpc("push_on", device);
    const isOn = () => owner.client.rpc("push_is_on", { p_endpoint: device.p_endpoint });
    expect((await isOn()).data).toBe(true);
    // Someone else cannot see it or turn it off.
    expect((await staff.client.rpc("push_is_on", { p_endpoint: device.p_endpoint })).data).toBe(
      false,
    );
    await staff.client.rpc("push_off", { p_endpoint: device.p_endpoint });
    expect(await members(true)).toHaveLength(1);

    await sql`delete from auth.sessions where user_id = ${owner.id}`;
    expect(await members(true)).toEqual([]);
  });
});

describe("rent reminders", () => {
  it("go out once a day, for rent due in 3 days, today or 3 days ago", async () => {
    const people = await Promise.all(
      [3, 0, -3, 5].map(async (days) => ({ days, ...(await resident()) })),
    );
    for (const person of people) {
      await turnOn(person.token);
      const { error } = await admin.from("invoices").insert({
        hostel_id: hostelId,
        resident_id: person.residentId,
        allocation_id: person.allocationId,
        period_month: `${daysFromToday(person.days).slice(0, 7)}-01`,
        amount: 500000,
        due_date: daysFromToday(person.days),
      });
      expect(error).toBeNull();
    }
    // Their payment is waiting for the hostel, so they are left alone.
    const paid = { days: 0, ...(await resident()) };
    await turnOn(paid.token);
    await admin.from("invoices").insert({
      hostel_id: hostelId,
      resident_id: paid.residentId,
      allocation_id: paid.allocationId,
      period_month: monthStart(0),
      amount: 500000,
      due_date: daysFromToday(0),
    });
    await sql`insert into public.upi_claims (hostel_id, resident_id, amount, paid_on, reference, vpa)
              values (${hostelId}, ${paid.residentId}, 500000, ${daysFromToday(0)}, '123456789012', 'pg@okaxis')`;

    const remind = async (time = "09:00") =>
      (await admin.rpc("push_rent_reminders", { p_now: `${daysFromToday(0)}T${time}:00+05:30` }))
        .data!;
    // A job that runs all day wakes nobody, and does not use up the day.
    expect(await remind("00:05")).toEqual([]);
    expect(await remind("07:59")).toEqual([]);
    expect(await remind("21:00")).toEqual([]);
    const due = (await remind()).map((row) => ({ token: row.token, due_in: row.due_in }));
    expect(due).toHaveLength(3);
    for (const { token, days } of people.slice(0, 3)) {
      expect(due).toContainEqual({ token, due_in: days });
    }
    expect(await remind()).toEqual([]);
  });
});

describe("nobody else", () => {
  it("can list phones, save one for a resident, or read the table", async () => {
    const me = await resident();
    for (const client of [anonClient(), owner.client]) {
      for (const { error } of [
        await client.rpc("push_residents", { p_hostel_id: hostelId }),
        await client.rpc("push_members", { p_hostel_id: hostelId, p_owner_only: false }),
        await client.rpc("push_rent_reminders"),
        await client.rpc("push_forget", { p_ids: [me.residentId] }),
        await client.rpc("resident_home_push_on", {
          p_token: me.token,
          ...phone(),
          p_language: "en",
        }),
      ]) {
        expect(error?.code).toBe("42501");
      }
    }
    expect((await anonClient().rpc("push_on", phone())).error?.code).toBe("42501");
  });

  it("can save an address that is not https", async () => {
    const device = { ...phone(), p_endpoint: "http://127.0.0.1/hook" };
    expect((await owner.client.rpc("push_on", device)).error?.code).toBe("23514");
  });
});
