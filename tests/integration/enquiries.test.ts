import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { connectToDatabase } from "../support/db";
import { daysFromToday, feeFixtures } from "../support/fees";
import { createUserFactory, type TestUser } from "../support/supabase";

/** People asking about a bed: who sees them, and how an enquiry ends. */
const PERMISSION_DENIED = "42501";
const sql = connectToDatabase();
const { admin, createUser, createHostel, cleanup } = createUserFactory();
const fees = feeFixtures(admin, () => owner);
let owner: TestUser;
let staff: TestUser;
let stranger: TestUser;
let hostelId: string;

let last = 0;
const newPhone = () => `98${String(10000000 + (last += 1))}`;

beforeAll(async () => {
  owner = await createUser({ fullName: "Bed Owner" });
  stranger = await createUser();
  hostelId = (await createHostel(owner.id)).id;
  await createHostel(stranger.id);
  staff = await createUser({ fullName: "Warden", profile: { role: "staff", hostel_id: hostelId } });
});

afterAll(async () => {
  await cleanup();
  await sql.end();
});

const ask = (user: TestUser, row: Record<string, unknown> = {}) =>
  user.client
    .from("enquiries")
    .insert({
      hostel_id: hostelId,
      full_name: "Asker",
      phone: newPhone(),
      follow_up_on: daysFromToday(1),
      ...row,
    })
    .select("id, phone, outcome, closed_at, recorded_by_name")
    .single();

const read = async (id: string) =>
  (await admin.from("enquiries").select("outcome, closed_at").eq("id", id).maybeSingle()).data;

describe("enquiries", () => {
  it("are added and seen by the hostel's own people only", async () => {
    const { data, error } = await ask(staff);
    expect(error).toBeNull();
    expect(data).toMatchObject({ outcome: null, closed_at: null, recorded_by_name: "Warden" });
    expect((await ask(stranger)).error?.code).toBe(PERMISSION_DENIED);
    expect((await stranger.client.from("enquiries").select("id")).data).toEqual([]);
    const { data: changed } = await stranger.client
      .from("enquiries")
      .update({ outcome: "lost" })
      .eq("id", data!.id)
      .select("id");
    expect(changed).toEqual([]);
    // Who asked, and who wrote it down, do not change.
    const { error: renamed } = await owner.client
      .from("enquiries")
      .update({ full_name: "Other" })
      .eq("id", data!.id);
    expect(renamed?.code).toBe(PERMISSION_DENIED);
  });

  it("hold one open entry per number, and can be closed and reopened", async () => {
    const { data } = await ask(owner);
    expect((await ask(staff, { phone: data!.phone })).error?.code).toBe("23505");
    const set = (outcome: string | null) =>
      staff.client.from("enquiries").update({ outcome }).eq("id", data!.id);
    expect((await set("lost")).error).toBeNull();
    expect((await read(data!.id))?.closed_at).not.toBeNull();
    // They ask again months later: a new entry, so the old one stays closed.
    expect((await ask(owner, { phone: data!.phone })).error).toBeNull();
    expect((await set(null)).error?.code).toBe("23505");
    await admin.from("enquiries").delete().eq("phone", data!.phone).is("outcome", null);
    expect((await set(null)).error).toBeNull();
    expect(await read(data!.id)).toEqual({ outcome: null, closed_at: null });
  });

  it("end when that person is registered, in this hostel only", async () => {
    const { data } = await ask(owner);
    const { id: elsewhere } = await createHostel(stranger.id);
    await fees.resident(elsewhere, { phone: data!.phone });
    expect((await read(data!.id))?.outcome).toBeNull();
    await fees.resident(hostelId, { phone: data!.phone });
    expect((await read(data!.id))?.outcome).toBe("joined");
  });

  it("go when the resident is erased", async () => {
    const { data } = await ask(owner);
    const residentId = await fees.resident(hostelId, {
      phone: data!.phone,
      status: "vacated",
    });
    const { error } = await owner.client.rpc("erase_resident", {
      p_resident_id: residentId,
      p_reason: "They asked for it",
    });
    expect(error).toBeNull();
    expect(await read(data!.id)).toBeNull();
  });

  it("are deleted 90 days after they close, or 180 days after the last word", async () => {
    const { data: recent } = await ask(owner);
    const { data: closed } = await ask(owner);
    const { data: silent } = await ask(owner);
    await admin.from("enquiries").update({ outcome: "lost" }).in("id", [recent!.id, closed!.id]);
    await sql.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update public.enquiries set closed_at = now() - interval '91 days' where id = ${closed!.id}`;
      await tx`update public.enquiries set updated_at = now() - interval '181 days',
                 follow_up_on = current_date - 181 where id = ${silent!.id}`;
    });
    await sql`select private.purge_enquiries()`;
    expect(await read(recent!.id)).not.toBeNull();
    expect(await read(closed!.id)).toBeNull();
    expect(await read(silent!.id)).toBeNull();
  });

  it("are in the owner's export", async () => {
    const { data, error } = await owner.client.rpc("export_hostel_data", {
      p_hostel_id: hostelId,
    });
    expect(error).toBeNull();
    expect((data as { enquiries: unknown[] }).enquiries.length).toBeGreaterThan(0);
  });
});
