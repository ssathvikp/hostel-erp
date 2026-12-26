import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { connectToDatabase } from "../support/db";
import { daysFromToday, feeFixtures, monthStart } from "../support/fees";
import { createUserFactory, type Client, type TestUser } from "../support/supabase";

/** Messages the hostel sends by hand: who is on the list, and how far it has got. */
const PERMISSION_DENIED = "42501";
const RENT = 800000;

const { admin, createUser, createHostel, cleanup } = createUserFactory();
const sql = connectToDatabase();
let owner: TestUser;
let staff: TestUser;
let stranger: TestUser;
let hostelId: string;
const fees = feeFixtures(admin, () => owner);

/** Owes last month's rent, which is overdue. */
let asha: string;
/** Owes nothing. */
let bala: string;
/** Said by UPI that everything is paid. */
let devi: string;
let gone: string;
const rooms: Record<string, string> = {};

async function move(name: string, start: string, end: string | null = null) {
  const id = await fees.resident(hostelId, { full_name: name });
  const bed = await fees.bed(hostelId);
  await fees.stay(hostelId, id, bed, start, { end });
  const { data } = await admin.from("beds").select("room_id").eq("id", bed).single();
  rooms[id] = data!.room_id;
  return id;
}

beforeAll(async () => {
  owner = await createUser({ fullName: "Message Owner" });
  stranger = await createUser();
  hostelId = (await createHostel(owner.id, { name: "Message PG" })).id;
  await createHostel(stranger.id);
  staff = await createUser({
    fullName: "Message Warden",
    profile: { role: "staff", hostel_id: hostelId },
  });
  await fees.setRate(hostelId, "single", RENT, monthStart(-12));
  asha = await move("Asha One", monthStart(-1));
  devi = await move("Devi Three", monthStart(-1));
  gone = await move("Gone Four", monthStart(-1), daysFromToday(-1));
  await fees.generate(hostelId, monthStart(-1));
  bala = await move("Bala Two", daysFromToday(0));
  await admin.from("rooms").update({ floor: 2 }).eq("id", rooms[bala]);

  await owner.client.rpc("set_upi_account", {
    p_hostel_id: hostelId,
    p_vpa: "message@okaxis",
    p_payee_name: "MESSAGE PG",
    p_enabled: true,
  });
  const { data: token } = await staff.client.rpc("resident_link", { p_resident_id: devi });
  const claim = await admin.rpc("resident_home_claim", {
    p_token: token!,
    p_amount: RENT,
    p_paid_on: daysFromToday(0),
    p_reference: "612345678901",
  });
  expect(claim.error).toBeNull();
});

afterAll(async () => {
  await cleanup();
  await sql.end();
});

async function audience(kind: string, value?: string, client: Client = staff.client) {
  const { data, error } = await client.rpc("message_audience", {
    p_hostel_id: hostelId,
    p_audience: kind,
    p_value: value,
  });
  expect(error).toBeNull();
  return data!.map((row) => row.resident_id).sort();
}

const create = (
  { body = "No water", kind = "everyone", value }: { body?: string; kind?: string; value?: string },
  client: Client = staff.client,
) =>
  client.rpc("create_resident_message", {
    p_hostel_id: hostelId,
    p_title: "Test",
    p_body: body,
    p_audience: kind,
    p_value: value,
  });

const sheet = async (id: string) =>
  (await staff.client.rpc("resident_message_sheet", { p_message_id: id })).data!;

describe("who gets it", () => {
  it("is everyone with a bed today, a floor, a room, or those who owe", async () => {
    expect(await audience("everyone")).toEqual([asha, bala, devi].sort());
    expect(await audience("floor", "2")).toEqual([bala]);
    expect(await audience("room", rooms[asha])).toEqual([asha]);
    // Devi's payment is waiting to be confirmed, and Gone has left.
    expect(await audience("owing")).toEqual([asha]);
    expect(await audience("overdue")).toEqual([asha]);
    expect(await audience("nobody-knows")).toEqual([]);
  });

  it("refuses a message to nobody, or without its floor", async () => {
    expect((await create({ kind: "floor", value: "9" })).error?.hint).toBe("message_nobody");
    expect((await create({ kind: "floor" })).error?.hint).toBe("message_nobody");
    expect((await create({ body: " " })).error).not.toBeNull();
  });
});

describe("links", () => {
  it("are made when missing, and never replaced", async () => {
    const live = () =>
      sql`select resident_id, token from public.resident_links where hostel_id = ${hostelId} and revoked_at is null`;
    const before = await live();
    expect(before.map((row) => row.resident_id)).toEqual([devi]);

    // Nothing is made for a message that does not use it.
    await create({ body: "No water" });
    expect(await live()).toHaveLength(1);

    const { data: id, error } = await create({ body: "Your page: {link}" });
    expect(error).toBeNull();
    const after = await live();
    expect(after).toHaveLength(3);
    expect(after.find((row) => row.resident_id === devi)?.token).toBe(before[0].token);

    const people = await sheet(id!);
    for (const person of people) {
      expect(person.link_token).toBe(
        after.find((row) => row.resident_id === person.resident_id)?.token,
      );
    }
    await create({ body: "Again: {link}" });
    expect((await live()).map((row) => row.token).sort()).toEqual(
      after.map((row) => row.token).sort(),
    );
  });
});

describe("sending", () => {
  it("keeps who was opened or skipped, by whom, and lets it be undone", async () => {
    const { data: id } = await create({});
    const mark = (resident: string, state: string, client: Client = staff.client) =>
      client.rpc("mark_message_recipient", {
        p_message_id: id!,
        p_resident_id: resident,
        p_state: state,
      });
    expect((await mark(asha, "opened")).error).toBeNull();
    expect((await mark(bala, "skipped", owner.client)).error).toBeNull();
    let people = new Map((await sheet(id!)).map((row) => [row.resident_id, row]));
    expect(people.get(asha)).toMatchObject({ opened_by_name: "Message Warden", skipped_at: null });
    expect(people.get(bala)?.skipped_at).not.toBeNull();
    expect(people.get(devi)).toMatchObject({ opened_at: null, skipped_at: null, owed: 0 });

    const list = await staff.client.rpc("resident_message_list", { p_hostel_id: hostelId });
    expect(list.data![0]).toMatchObject({ id, people: 3, opened: 1 });

    await mark(asha, "undo");
    people = new Map((await sheet(id!)).map((row) => [row.resident_id, row]));
    expect(people.get(asha)).toMatchObject({ opened_at: null, opened_by_name: null });
    expect((await mark(asha, "read")).error?.hint).toBe("message_state");
    expect((await mark(gone, "opened")).error?.hint).toBe("message_recipient");
  });

  it("reads dues and beds as they are now, not as they were", async () => {
    const id = (await create({ kind: "owing" })).data!;
    expect(await sheet(id)).toMatchObject([{ resident_id: asha, owed: RENT, here: true }]);
    const invoice = await fees.invoiceFor(asha, monthStart(-1));
    const { data: payment } = await staff.client.rpc("record_payment", {
      p_invoice_id: invoice!.id,
      p_amount: RENT,
      p_paid_at: daysFromToday(0),
      p_mode: "cash",
    });
    expect((await sheet(id))[0].owed).toBe(0);
    await owner.client
      .from("payments")
      .update({ void_reason: "Test" })
      .eq("id", (payment as unknown as { payment_id: string }).payment_id);
    await sql`update public.allocations set end_date = ${daysFromToday(-1)}, vacate_reason = 'moved_out' where resident_id = ${asha}`;
    expect((await sheet(id))[0].here).toBe(false);
  });
});

describe("privacy", () => {
  it("shows and allows nothing to another hostel, and no direct writes", async () => {
    const id = (await create({})).data!;
    const other = stranger.client;
    expect((await create({}, other)).error?.code).toBe(PERMISSION_DENIED);
    const calls = [
      other.rpc("message_audience", { p_hostel_id: hostelId }),
      other.rpc("resident_message_sheet", { p_message_id: id }),
      other.rpc("resident_message_sheet", { p_message_id: randomUUID() }),
      other.rpc("mark_message_recipient", {
        p_message_id: id,
        p_resident_id: bala,
        p_state: "opened",
      }),
    ];
    for (const { error } of await Promise.all(calls)) expect(error?.code).toBe(PERMISSION_DENIED);
    const seen = await other.from("resident_messages").select("id");
    expect(seen.data).toEqual([]);
    expect((await other.rpc("resident_message_list", { p_hostel_id: hostelId })).data).toEqual([]);
    const direct = await owner.client.from("resident_messages").delete().eq("id", id);
    expect(direct.error?.code).toBe(PERMISSION_DENIED);
  });

  it("is in the export, leaves erased residents out, and goes after 90 days", async () => {
    const id = (await create({})).data!;
    const { data } = await owner.client.rpc("export_hostel_data", { p_hostel_id: hostelId });
    const dump = data as unknown as Record<string, { id: string }[]>;
    expect(dump.resident_messages.map((row) => row.id)).toContain(id);
    expect(dump.resident_message_recipients.length).toBeGreaterThan(0);

    await sql`update public.residents set erased_at = now() where id = ${bala}`;
    expect(
      await sql`select 1 from public.resident_message_recipients where resident_id = ${bala}`,
    ).toHaveLength(0);

    await sql`update public.resident_messages set created_at = now() - interval '91 days' where id = ${id}`;
    await sql`select private.purge_resident_messages()`;
    expect(await sql`select 1 from public.resident_messages where id = ${id}`).toHaveLength(0);
    expect(
      await sql`select 1 from public.resident_messages where hostel_id = ${hostelId}`,
    ).not.toHaveLength(0);
  });
});
