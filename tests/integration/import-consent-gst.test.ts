import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { feeFixtures, monthStart } from "../support/fees";
import { fakeIdHash, randomMobile } from "../support/residents";
import { createUserFactory, type TestUser } from "../support/supabase";

/** Moving in from a spreadsheet, consent to the privacy notice, and GST on invoices. */
const PERMISSION_DENIED = "42501";
const { admin, createUser, createHostel, cleanup } = createUserFactory();
let owner: TestUser;
let staff: TestUser;
let hostelId: string;
const fees = feeFixtures(admin, () => owner);

afterAll(cleanup);

beforeAll(async () => {
  owner = await createUser({ fullName: "Import Owner" });
  hostelId = (await createHostel(owner.id, { name: "Import PG" })).id;
  staff = await createUser({ fullName: "Warden", profile: { role: "staff", hostel_id: hostelId } });
});

describe("import", () => {
  const rooms = (user: TestUser, numbers: string[]) =>
    user.client.rpc("import_rooms", {
      p_hostel_id: hostelId,
      p_rows: numbers.map((room_number, i) => ({
        line: i + 2,
        room_number,
        floor: 1,
        sharing_type: "double",
        capacity: 2,
      })),
    });
  const person = (line: number, extra: Record<string, string | number> = {}) => ({
    line,
    full_name: `Imported ${line}`,
    phone: randomMobile(),
    gender: "female",
    dob: "2003-08-15",
    permanent_address: "12 Example Street",
    joining_date: monthStart(-3),
    ...extra,
  });
  const people = (user: TestUser, rows: ReturnType<typeof person>[]) =>
    user.client.rpc("import_residents", { p_hostel_id: hostelId, p_rows: rows });
  const count = async (table: "rooms" | "residents" | "resident_charges" | "deposit_ledger") =>
    (await admin.from(table).select("id", { count: "exact", head: true }).eq("hostel_id", hostelId))
      .count;

  it("adds rooms with their beds, for the owner only, or nothing at all", async () => {
    expect((await rooms(staff, ["101"])).error?.code).toBe(PERMISSION_DENIED);
    expect((await rooms(owner, ["101", "102"])).data).toBe(2);
    const again = await rooms(owner, ["103", "101"]);
    expect(again.error).toMatchObject({
      hint: "import_row",
      message: "Line 3: room 101 already exists",
    });
    expect(await count("rooms")).toBe(2);
    expect((await rooms(owner, [])).error?.hint).toBe("import_size");
  });

  it("gives residents their beds from the joining date without charging them again", async () => {
    await owner.client
      .from("deposit_amounts")
      .insert({ hostel_id: hostelId, sharing_type: "double", amount: 1000000 });
    await owner.client
      .from("message_settings")
      .insert({ hostel_id: hostelId, stay_messages: true });
    const { data, error } = await people(owner, [
      person(2, { room_number: "101", rent: 700000 }),
      person(3, { room_number: "101" }),
      person(4, {
        full_name: "Older file",
        id_proof_type: "aadhaar",
        id_proof_last4: "9012",
        id_proof_hash: fakeIdHash(),
      }),
    ]);
    expect(error).toBeNull();
    expect(data).toEqual({ residents: 3, stays: 2 });
    const { data: withIdProof } = await admin
      .from("residents")
      .select("full_name, id_proof_last4")
      .eq("hostel_id", hostelId)
      .not("id_proof_type", "is", null);
    expect(withIdProof).toEqual([{ full_name: "Older file", id_proof_last4: "9012" }]);
    expect(await count("deposit_ledger")).toBe(0);
    expect(await count("resident_charges")).toBe(0);
    const { count: sms } = await admin
      .from("sms_outbox")
      .select("id", { count: "exact", head: true })
      .eq("hostel_id", hostelId);
    expect(sms).toBe(0);
    const { data: stays } = await admin
      .from("allocations")
      .select("start_date, rent_override")
      .eq("hostel_id", hostelId)
      .order("rent_override");
    expect(stays).toEqual([
      { start_date: monthStart(-3), rent_override: 700000 },
      { start_date: monthStart(-3), rent_override: null },
    ]);
  });

  it("names the line that failed and saves none of the file", async () => {
    const before = await count("residents");
    const full = await people(owner, [person(2), person(3, { room_number: "101" })]);
    expect(full.error?.message).toBe("Line 3: room 101 does not exist or has no free bed");
    const early = await people(owner, [
      person(2, { room_number: "102", joining_date: monthStart(1) }),
    ]);
    expect(early.error?.message).toBe("Line 2: a stay cannot start in the future");
    const twin = person(2);
    const repeated = await people(owner, [twin, { ...person(3), phone: twin.phone }]);
    expect(repeated.error?.message).toMatch(/^Line 3: a resident with this phone number/);
    expect((await people(staff, [person(2)])).error?.code).toBe(PERMISSION_DENIED);
    expect(await count("residents")).toBe(before);
  });
});

describe("consent", () => {
  it("is recorded at the desk or by the resident, and withdrawn with both dates kept", async () => {
    const residentId = await fees.resident(hostelId);
    await fees.stay(hostelId, residentId, await fees.bed(hostelId), monthStart(-1));
    const record = (user: TestUser, given: boolean) =>
      user.client.rpc("record_consent", {
        p_resident_id: residentId,
        p_version: "v1",
        p_given: given,
      });
    const stranger = await createUser();
    expect((await record(stranger, true)).error?.code).toBe(PERMISSION_DENIED);
    expect((await record(staff, true)).error).toBeNull();
    expect((await record(staff, true)).error).toBeNull();
    expect((await record(staff, false)).error).toBeNull();

    const { data: token } = await staff.client.rpc("resident_link", { p_resident_id: residentId });
    const version = async () =>
      ((await admin.rpc("resident_home", { p_token: token! })).data as { consent_version: string })
        .consent_version;
    expect(await version()).toBeNull();
    await admin.rpc("resident_home_consent", { p_token: token!, p_version: "v2" });
    expect(await version()).toBe("v2");

    const { data } = await owner.client
      .from("resident_consents")
      .select("notice_version, method, recorded_by_name, withdrawn_at")
      .eq("resident_id", residentId)
      .order("given_at");
    expect(data).toEqual([
      {
        notice_version: "v1",
        method: "in_person",
        recorded_by_name: "Warden",
        withdrawn_at: expect.any(String),
      },
      {
        notice_version: "v2",
        method: "resident_page",
        recorded_by_name: null,
        withdrawn_at: null,
      },
    ]);
  });
});

describe("GST", () => {
  async function invoiceWith(gstin: string | null) {
    const hostel = await createHostel(owner.id, { name: gstin ? "GST PG" : "Plain PG", gstin });
    const { error } = await owner.client
      .from("hostels")
      .update({ rent_gst_rate_bps: 1200, rent_sac_code: "996322" })
      .eq("id", hostel.id);
    expect(error).toBeNull();
    const residentId = await fees.billedResident(hostel.id, 1120000);
    await fees.generate(hostel.id, monthStart(-1));
    const { data } = await admin
      .from("invoice_lines")
      .select("amount, gst_rate_bps, sac_code, cgst, sgst, invoices!inner(amount, resident_id)")
      .eq("invoices.resident_id", residentId);
    return { hostelId: hostel.id, line: data![0] };
  }

  it("is carved out of the price, so the resident pays the same", async () => {
    const { line, hostelId: id } = await invoiceWith("29ABCDE1234F1Z5");
    expect(line).toMatchObject({
      amount: 1120000,
      gst_rate_bps: 1200,
      sac_code: "996322",
      cgst: 60000,
      sgst: 60000,
      invoices: { amount: 1120000 },
    });
    const { data: csv } = await owner.client.rpc("gst_register_csv", {
      p_hostel_id: id,
      p_month: monthStart(-1),
    });
    expect(csv).toMatch(/"996322",12\.00,10000\.00,600\.00,600\.00,11200\.00,"Issued"/);
  });

  it("is never shown by a hostel without a GSTIN", async () => {
    expect((await invoiceWith(null)).line).toMatchObject({ gst_rate_bps: 0, cgst: 0, sgst: 0 });
  });

  it("is the owner's to set", async () => {
    const { data } = await staff.client
      .from("hostels")
      .update({ rent_gst_rate_bps: 500 })
      .eq("id", hostelId)
      .select("id");
    expect(data ?? []).toEqual([]);
  });
});
