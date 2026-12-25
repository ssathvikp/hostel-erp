import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { daysFromToday } from "../support/fees";
import { anonClient, createUserFactory, TEST_PASSWORD, type TestUser } from "../support/supabase";

/** EP-12: staff sign-ins, invitations, pay that only the owner sees, and spending. */
const PERMISSION_DENIED = "42501";
const { admin, createUser, createHostel, track, cleanup } = createUserFactory();
let owner: TestUser;
let staff: TestUser;
let stranger: TestUser;
let hostelId: string;
let secondId: string;

afterAll(cleanup);

beforeAll(async () => {
  owner = await createUser({ fullName: "Staff Owner" });
  stranger = await createUser();
  hostelId = (await createHostel(owner.id, { name: "Staff PG" })).id;
  await createHostel(stranger.id);
  // A second hostel needs a plan that allows it; the limit is not what is tested here.
  secondId = (await createHostel(owner.id, { name: "Second PG" })).id;
  staff = await createUser({ fullName: "Warden", profile: { role: "staff", hostel_id: hostelId } });
});

const access = (user: TestUser, active: boolean, hostel?: string) =>
  user.client.rpc("set_staff_access", {
    p_profile_id: staff.id,
    p_active: active,
    p_hostel_id: hostel,
  });

const hostelsSeenBy = async (user: TestUser) =>
  (await user.client.from("hostels").select("id")).data!.map((row) => row.id);

describe("staff access", () => {
  it("is turned off, on and moved only by the owner, and works at once", async () => {
    for (const user of [staff, stranger]) {
      expect((await access(user, false)).error?.code).toBe(PERMISSION_DENIED);
    }
    expect((await access(owner, false)).error).toBeNull();
    expect(await hostelsSeenBy(staff)).toEqual([]);
    expect((await access(owner, true, secondId)).error).toBeNull();
    expect(await hostelsSeenBy(staff)).toEqual([secondId]);
    expect((await access(owner, true, hostelId)).error).toBeNull();
    expect(await hostelsSeenBy(staff)).toEqual([hostelId]);
  });

  it("cannot be given back by the staff member", async () => {
    const { error } = await staff.client
      .from("profiles")
      .update({ disabled_at: null })
      .eq("id", staff.id);
    expect(error?.code).toBe(PERMISSION_DENIED);
  });
});

describe("invitations", () => {
  const invite = (user: TestUser, email: string) =>
    user.client.rpc("invite_staff", {
      p_hostel_id: hostelId,
      p_email: email,
      p_full_name: "New Warden",
    });
  const open = async (token: string) =>
    (await admin.rpc("staff_invitation", { p_token: token })).data;

  async function account(email: string) {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: TEST_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: "New Warden" },
    });
    expect(error).toBeNull();
    track(data.user!.id);
    return data.user!.id;
  }

  it("come from the owner, and only the newest link works", async () => {
    const email = `invite-${randomUUID()}@example.com`;
    expect((await invite(staff, email)).error?.code).toBe(PERMISSION_DENIED);
    const first = (await invite(owner, email)).data!;
    const second = (await invite(owner, email.toUpperCase())).data!;
    expect(await open(first)).toBeNull();
    expect(await open(second)).toEqual({ hostel_name: "Staff PG", email, full_name: "New Warden" });
    // The page's lookup is not open to the public API.
    expect((await anonClient().rpc("staff_invitation", { p_token: second })).error?.code).toBe(
      PERMISSION_DENIED,
    );
  });

  it("make the invited address staff of that hostel, once", async () => {
    const email = `invite-${randomUUID()}@example.com`;
    const token = (await invite(owner, email)).data!;
    const accept = (id: string) =>
      admin.rpc("accept_staff_invitation", { p_token: token, p_user_id: id });
    const wrong = await account(`other-${randomUUID()}@example.com`);
    expect((await accept(wrong)).error?.hint).toBe("invitation_account");
    const id = await account(email);
    expect((await accept(id)).error).toBeNull();
    const { data } = await admin.from("profiles").select("role, hostel_id").eq("id", id).single();
    expect(data).toEqual({ role: "staff", hostel_id: hostelId });
    expect((await accept(id)).error?.hint).toBe("invitation_not_found");
  });

  it("stop working when cancelled", async () => {
    const email = `invite-${randomUUID()}@example.com`;
    const token = (await invite(owner, email)).data!;
    const { data } = await owner.client
      .from("staff_invitations")
      .select("id")
      .eq("email", email)
      .single();
    const revoke = (user: TestUser) =>
      user.client.rpc("revoke_staff_invitation", { p_id: data!.id });
    expect((await revoke(stranger)).error?.hint).toBe("invitation_not_found");
    expect((await revoke(owner)).error).toBeNull();
    expect(await open(token)).toBeNull();
  });
});

describe("pay and spending", () => {
  let recordId: string;
  const spend = (user: TestUser, row: Record<string, unknown> = {}) =>
    user.client
      .from("expenses")
      .insert({
        hostel_id: hostelId,
        category: "groceries",
        amount: 50000,
        spent_on: daysFromToday(0),
        mode: "cash",
        ...row,
      })
      .select("id, recorded_by_name")
      .single();

  beforeAll(async () => {
    const { data, error } = await owner.client
      .from("staff_records")
      .insert({ hostel_id: hostelId, full_name: "Cook", job: "cook", monthly_salary: 1500000 })
      .select("id")
      .single();
    expect(error).toBeNull();
    recordId = data!.id;
  });

  it("keeps staff records from staff", async () => {
    expect((await staff.client.from("staff_records").select("id")).data).toEqual([]);
    const { error } = await staff.client
      .from("staff_records")
      .insert({ hostel_id: hostelId, full_name: "Me", job: "warden" });
    expect(error?.code).toBe(PERMISSION_DENIED);
  });

  it("lets staff record day-to-day spending but neither see nor record salaries", async () => {
    const mine = await spend(staff);
    expect(mine.data?.recorded_by_name).toBe("Warden");
    const salary = { category: "salary", staff_record_id: recordId, amount: 1500000 };
    expect((await spend(staff, salary)).error?.code).toBe(PERMISSION_DENIED);
    expect((await spend(owner, salary)).error).toBeNull();
    expect((await spend(stranger)).error?.code).toBe(PERMISSION_DENIED);
    expect((await spend(owner, { spent_on: daysFromToday(1) })).error?.hint).toBe("expense_future");

    const report = async (user: TestUser) =>
      (
        await user.client.rpc("expense_report", {
          p_hostel_id: hostelId,
          p_from: daysFromToday(0),
          p_to: daysFromToday(0),
        })
      ).data;
    expect(await report(staff)).toEqual([{ category: "groceries", entries: 1, amount: 50000 }]);
    expect((await report(owner))?.map((row) => row.category)).toEqual(["salary", "groceries"]);
    const { data: csv } = await staff.client.rpc("expenses_csv", {
      p_hostel_id: hostelId,
      p_from: daysFromToday(0),
      p_to: daysFromToday(0),
    });
    expect(csv).toContain("groceries");
    expect(csv).not.toContain("salary");
  });

  it("voids once, by the owner, and stops counting the money", async () => {
    const { data } = await spend(owner, { category: "gas", amount: 90000 });
    const voided = (user: TestUser, reason: string) =>
      user.client
        .from("expenses")
        .update({ void_reason: reason })
        .eq("id", data!.id)
        .select("voided_at");
    expect((await voided(staff, "x")).data).toEqual([]);
    expect((await voided(owner, "Entered twice")).data?.[0].voided_at).toBeTruthy();
    expect((await voided(owner, "Again")).error?.hint).toBe("expense_void");
    const { data: report } = await owner.client.rpc("expense_report", {
      p_hostel_id: hostelId,
      p_from: daysFromToday(0),
      p_to: daysFromToday(0),
    });
    expect(report?.map((row) => row.category)).not.toContain("gas");
  });

  it("shows an owner every hostel side by side, and nobody else's", async () => {
    const report = async (user: TestUser) =>
      (
        await user.client.rpc("branch_report", {
          p_from: daysFromToday(0),
          p_to: daysFromToday(0),
        })
      ).data!;
    const rows = await report(owner);
    expect(rows.map((row) => row.hostel_name)).toEqual(["Second PG", "Staff PG"]);
    expect(rows[1].spent).toBe(1550000);
    expect(await report(staff)).toEqual([]);
  });
});
