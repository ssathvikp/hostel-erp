import { randomBytes, randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { formatPaise } from "@/lib/money";

import { connectToDatabase } from "../support/db";
import { daysFromToday, feeFixtures, monthStart } from "../support/fees";
import { createUserFactory, type Client, type TestUser } from "../support/supabase";

/** Messages the app sends to many: who fits, what each is asked for, and what is kept. */
const PERMISSION_DENIED = "42501";
const RENT = 800000;

const { admin, createUser, createHostel, cleanup } = createUserFactory();
const sql = connectToDatabase();
let owner: TestUser;
let staff: TestUser;
let stranger: TestUser;
let hostelId: string;
const fees = feeFixtures(admin, () => owner);

/** One unpaid bill, due on any day: generated ones are due in their own month. */
async function billed(name: string, due: string) {
  const id = await fees.resident(hostelId, { full_name: name });
  const stay = await fees.stay(hostelId, id, await fees.bed(hostelId), monthStart(-1));
  await sql.begin(async (tx) => {
    const [invoice] = await tx`
      insert into public.invoices (hostel_id, resident_id, allocation_id, period_month, amount, due_date)
      values (${hostelId}, ${id}, ${stay}, ${`${due.slice(0, 7)}-01`}, ${RENT}, ${due}) returning id`;
    await tx`
      insert into public.invoice_lines (hostel_id, invoice_id, position, kind, description, amount)
      values (${hostelId}, ${invoice.id}, 1, 'rent', 'Rent', ${RENT})`;
  });
  return id;
}

async function pay(residentId: string, amount: number) {
  const [invoice] = await sql`select id from public.invoices where resident_id = ${residentId}`;
  const { error } = await owner.client.rpc("record_payment", {
    p_invoice_id: invoice.id,
    p_amount: amount,
    p_paid_at: daysFromToday(0),
    p_mode: "cash",
  });
  expect(error).toBeNull();
}

const link = async (residentId: string) =>
  (await owner.client.rpc("resident_link", { p_resident_id: residentId })).data!;

async function claim(residentId: string, amount: number) {
  const { error } = await admin.rpc("resident_home_claim", {
    p_token: await link(residentId),
    p_amount: amount,
    p_paid_on: daysFromToday(0),
    p_reference: String(600000000000 + Math.floor(Math.random() * 1e11)),
  });
  expect(error).toBeNull();
}

beforeAll(async () => {
  owner = await createUser({ fullName: "Mass Owner" });
  stranger = await createUser();
  hostelId = (await createHostel(owner.id, { name: "Mass PG" })).id;
  await createHostel(stranger.id);
  staff = await createUser({
    fullName: "Mass Warden",
    profile: { role: "staff", hostel_id: hostelId },
  });
  await owner.client.rpc("set_upi_account", {
    p_hostel_id: hostelId,
    p_vpa: "mass@okaxis",
    p_payee_name: "MASS PG",
    p_enabled: true,
  });
});

afterAll(async () => {
  await cleanup();
  await sql.end();
});

interface Send {
  request?: string;
  body?: string;
  kind?: string;
  audience?: string;
  again?: string[];
  sms?: boolean;
  repeat?: boolean;
}
const send = (to: string[], options: Send = {}, client: Client = staff.client) => {
  const kind = options.kind ?? "general";
  return client.rpc("send_mass_message", {
    p_hostel_id: hostelId,
    p_request_id: options.request ?? randomUUID(),
    p_title: "Test",
    p_body: options.body ?? "{name}: {amount} by {date}",
    p_kind: kind,
    p_audience: options.audience ?? (kind === "general" ? "chosen" : "owing"),
    p_resident_ids: to,
    p_again: options.again,
    p_sms: options.sms,
    p_repeat: options.repeat ?? true,
  });
};
const people = async () => {
  const { data, error } = await staff.client.rpc("mass_message_people", { p_hostel_id: hostelId });
  expect(error).toBeNull();
  return new Map(data!.map((row) => [row.resident_id, row]));
};
const sheet = async (id: string) =>
  new Map(
    (await staff.client.rpc("resident_message_sheet", { p_message_id: id })).data!.map((row) => [
      row.resident_id,
      row,
    ]),
  );
const inbox = async (residentId: string) =>
  (await sql`
    select m.body, m.sender_name from public.resident_thread_messages m
      join public.resident_threads t on t.id = m.thread_id
     where t.resident_id = ${residentId} order by m.created_at`) as unknown as {
    body: string;
    sender_name: string;
  }[];

describe("which fee message fits", () => {
  it("is decided by each person's own bills and payments", async () => {
    const upcoming = await billed("Upcoming", daysFromToday(4));
    const late = await billed("Late", daysFromToday(-4));
    const part = await billed("Part", daysFromToday(4));
    await pay(part, 500000);
    const paid = await billed("Paid", daysFromToday(-4));
    await pay(paid, RENT);
    const said = await billed("Said Paid", daysFromToday(-4));
    await claim(said, RENT);
    const some = await billed("Said Some", daysFromToday(-4));
    await claim(some, 300000);

    const list = await people();
    expect(list.get(upcoming)).toMatchObject({
      fee_group: "fee_reminder",
      fee_amount: RENT,
      fee_due: daysFromToday(4),
      fee_late: false,
    });
    expect(list.get(late)).toMatchObject({
      fee_group: "fee_pending",
      fee_amount: RENT,
      fee_late: true,
    });
    expect(list.get(part)).toMatchObject({
      fee_group: "fee_pending",
      fee_amount: RENT - 500000,
      fee_late: false,
    });
    expect(list.get(paid)).toMatchObject({ fee_group: null, owed: 0 });
    expect(list.get(said)).toMatchObject({ fee_group: "waiting", waiting: RENT, owed: 0 });
    expect(list.get(some)).toMatchObject({
      fee_group: "fee_pending",
      fee_amount: RENT - 300000,
      waiting: 300000,
    });

    // The same total as the balances the Fees pages read.
    const { data } = await owner.client
      .from("resident_balances")
      .select("resident_id, outstanding")
      .eq("hostel_id", hostelId);
    for (const row of data!) {
      const person = list.get(row.resident_id!)!;
      expect(person.owed + person.waiting, person.full_name).toBe(row.outstanding);
    }
  });
});

describe("sending", () => {
  it("reads amounts again, and passes over whoever no longer fits", async () => {
    const late = await billed("Ravi Kumar", daysFromToday(-3));
    const pays = await billed("Pays Now", daysFromToday(-3));
    const halves = await billed("Half Now", daysFromToday(-3));
    const claims = await billed("Claims Now", daysFromToday(-3));
    const upcoming = await billed("Not Late", daysFromToday(3));
    const gone = await billed("Gone Now", daysFromToday(-3));
    // All of this happens after the list was opened.
    await pay(pays, RENT);
    await pay(halves, 200000);
    await claim(claims, RENT);
    await sql`update public.allocations set end_date = ${daysFromToday(-1)}, vacate_reason = 'moved_out' where resident_id = ${gone}`;

    const { data: id, error } = await send([late, pays, halves, claims, upcoming, gone], {
      kind: "fee_pending",
    });
    expect(error).toBeNull();
    const result = await sheet(id!);
    expect(result.get(late)).toMatchObject({ left_out: null, amount: RENT, had_page: false });
    expect(result.get(late)!.in_app_at).not.toBeNull();
    expect(result.get(late)!.link_token).toMatch(/^[0-9a-f]{48}$/);
    expect(result.get(pays)).toMatchObject({ left_out: "paid", in_app_at: null });
    expect(result.get(halves)).toMatchObject({ left_out: null, amount: RENT - 200000 });
    expect(result.get(claims)).toMatchObject({ left_out: "waiting", in_app_at: null });
    expect(result.get(upcoming)).toMatchObject({ left_out: "changed" });
    expect(result.get(gone)).toMatchObject({ left_out: "left" });

    const [message] = await inbox(late);
    expect(message.body).toMatch(/^Ravi: ₹8,000 by \d{1,2} [A-Z][a-z]{2} \d{4}$/);
    expect(message.sender_name).toBe("Mass Warden");
    expect((await inbox(halves))[0].body).toMatch(/^Half: ₹6,000 by/);
    expect(await inbox(pays)).toEqual([]);

    // The resident reads it on their own page.
    const home = await admin.rpc("resident_home_thread", {
      p_token: result.get(late)!.link_token,
      p_audience: "office",
      p_session: "",
    });
    expect((home.data as unknown as { body: string }[])[0].body).toBe(message.body);
  });

  it("refuses when nobody is left, and keeps nothing of it", async () => {
    const paid = await billed("All Paid", daysFromToday(-3));
    await pay(paid, RENT);
    const request = randomUUID();
    const { error } = await send([paid], { kind: "fee_pending", request });
    expect(error?.hint).toBe("message_nobody");
    expect((await send([])).error?.hint).toBe("message_nobody");
    expect(
      await sql`select 1 from public.resident_messages where request_id = ${request}`,
    ).toHaveLength(0);
  });

  it("sends once for a double tap, and warns about the same words again", async () => {
    const one = await billed("Double Tap", daysFromToday(3));
    const request = randomUUID();
    const body = `No water ${request}`;
    const both = await Promise.all([
      send([one], { request, body, repeat: false }),
      send([one], { request, body, repeat: false }, owner.client),
    ]);
    expect(both.map(({ error }) => error)).toEqual([null, null]);
    expect(both[0].data).toBe(both[1].data);
    expect(await inbox(one)).toHaveLength(1);

    expect((await send([one], { body, repeat: false })).error?.hint).toBe("message_repeat");
    expect((await send([one], { body, repeat: true })).error).toBeNull();
    expect(await inbox(one)).toHaveLength(2);
  });

  it("reminds nobody twice in a day unless they are named again", async () => {
    const one = await billed("Once A Day", daysFromToday(3));
    const two = await billed("Second Person", daysFromToday(3));
    expect((await people()).get(one)!.reminded_at).toBeNull();
    // Two people press at the same moment.
    const both = await Promise.all([
      send([one], { kind: "fee_reminder" }),
      send([one], { kind: "fee_reminder" }, owner.client),
    ]);
    expect(both.map(({ error }) => error?.hint ?? null).sort()).toEqual(["message_nobody", null]);
    expect(await inbox(one)).toHaveLength(1);
    expect((await people()).get(one)!.reminded_at).not.toBeNull();

    const { data: id } = await send([one, two], { kind: "fee_reminder" });
    expect((await sheet(id!)).get(one)).toMatchObject({ left_out: "reminded" });
    expect((await sheet(id!)).get(two)).toMatchObject({ left_out: null });
    expect((await send([one], { kind: "fee_reminder", again: [one] })).error).toBeNull();
    expect(await inbox(one)).toHaveLength(2);

    // Yesterday's does not count.
    await sql`update public.resident_message_recipients set in_app_at = now() - interval '1 day' where resident_id = ${one} and in_app_at is not null`;
    expect((await people()).get(one)!.reminded_at).toBeNull();
  });

  it("does not put a page link on that page, and makes the missing links", async () => {
    const one = await billed("Link Person", daysFromToday(3));
    const { data: id } = await send([one], { body: "Your page: {link}" });
    expect((await sheet(id!)).get(one)).toMatchObject({ in_app_at: null, left_out: null });
    expect((await sheet(id!)).get(one)!.link_token).toMatch(/^[0-9a-f]{48}$/);
    expect(await inbox(one)).toEqual([]);
  });

  it("leaves a waiting question waiting, and is no conversation by itself", async () => {
    const asked = await billed("Asked First", daysFromToday(3));
    const quiet = await billed("Quiet One", daysFromToday(3));
    const token = await link(asked);
    const write = (to: string, body: string) =>
      admin.rpc("resident_home_send", {
        p_token: to,
        p_audience: "office",
        p_session: "",
        p_body: body,
      });
    expect((await write(token, "When is the fan fixed?")).error).toBeNull();
    await send([asked, quiet], { body: "Holiday tomorrow" });
    const thread = async (id: string) =>
      (
        await sql`select waiting, hostel_unread, resident_unread, mass_only from public.resident_threads where resident_id = ${id}`
      )[0];
    expect(await thread(asked)).toEqual({
      waiting: true,
      hostel_unread: true,
      resident_unread: true,
      mass_only: false,
    });
    expect(await thread(quiet)).toMatchObject({ waiting: false, mass_only: true });
    expect((await write(await link(quiet), "Thank you")).error).toBeNull();
    expect(await thread(quiet)).toMatchObject({ waiting: true, mass_only: false });
  });

  it("writes money the way the app does, and leaves a name alone", async () => {
    for (const paise of [0, 99900, 100000, 850050, 1234567800, 12345678905]) {
      const [{ text }] = await sql`select private.rupees(${paise}) as text`;
      expect(text).toBe(formatPaise(paise));
    }
    const [{ text }] =
      await sql`select private.fill_message('Hi {name} {nope} {', '{"{name}": "{amount}", "{amount}": "x"}'::jsonb) as text`;
    expect(text).toBe("Hi {amount} {nope} {");
  });
});

describe("by SMS", () => {
  const queued = (residentId: string) =>
    sql`select kind, variables, dedupe_key from public.sms_outbox where resident_id = ${residentId} order by created_at`;

  it("uses the registered words that are true for each person", async () => {
    const late = await billed("Sms Late", daysFromToday(-3));
    const part = await billed("Sms Part", daysFromToday(3));
    await pay(part, 300000);
    const { data: id, error } = await send(
      [late, part],
      { kind: "fee_pending", sms: true },
      owner.client,
    );
    expect(error).toBeNull();
    expect(await queued(late)).toMatchObject([{ kind: "fee_overdue" }]);
    // Part paid but not late: "overdue" would be a lie.
    const [due] = await queued(part);
    expect(due.kind).toBe("fee_due");
    expect(due.variables.slice(0, 2)).toEqual(["Rs 5000", "Mass PG"]);
    expect((await sheet(id!)).get(late)).toMatchObject({ sms_attempts: 0, sms_sent_at: null });

    // The daily reminder does not send the same one again.
    await owner.client
      .from("message_settings")
      .upsert({ hostel_id: hostelId, fee_reminders: true, remind_days_before: 5 });
    await sql`select private.queue_fee_reminders()`;
    expect(await queued(late)).toHaveLength(1);
    expect(await queued(part)).toHaveLength(1);

    // Paying stops what has not gone out.
    await pay(late, RENT);
    expect((await sheet(id!)).get(late)!.sms_cancelled_at).not.toBeNull();
  });

  it("is for the owner, who pays for it", async () => {
    const one = await billed("Sms Staff", daysFromToday(-3));
    const refused = await send([one], { kind: "fee_pending", sms: true });
    expect(refused.error?.code).toBe(PERMISSION_DENIED);
    expect(await inbox(one)).toEqual([]);
  });
});

describe("phone notifications", () => {
  it("are handed out once, and the result is kept for each person", async () => {
    const on = await billed("Phone On", daysFromToday(3));
    const off = await billed("Phone Off", daysFromToday(3));
    await admin.rpc("resident_home_push_on", {
      p_token: await link(on),
      p_endpoint: `https://fcm.googleapis.com/fcm/send/${randomBytes(12).toString("hex")}`,
      p_p256dh: randomBytes(65).toString("base64url"),
      p_auth: randomBytes(16).toString("base64url"),
      p_language: "te",
    });
    const id = (await send([on, off])).data!;
    const start = () => admin.rpc("mass_message_push_start", { p_message_id: id });
    expect((await start()).data).toMatchObject([{ resident_id: on, language: "te" }]);
    expect((await start()).data).toEqual([]);
    await admin.rpc("mass_message_push_done", { p_message_id: id, p_reached: [on] });
    const result = await sheet(id);
    expect(result.get(on)!.push_state).toBe("sent");
    expect(result.get(off)!.push_state).toBe("off");
    for (const client of [owner.client, staff.client]) {
      const call = await client.rpc("mass_message_push_start", { p_message_id: id });
      expect(call.error?.code).toBe(PERMISSION_DENIED);
    }
  });
});

describe("other hostels", () => {
  it("can neither see nor send, and their residents are ignored", async () => {
    const mine = await billed("Mine Only", daysFromToday(3));
    const other = stranger.client;
    expect((await send([mine], {}, other)).error?.code).toBe(PERMISSION_DENIED);
    const list = await other.rpc("mass_message_people", { p_hostel_id: hostelId });
    expect(list.error?.code).toBe(PERMISSION_DENIED);
    expect(await inbox(mine)).toEqual([]);

    const [{ id: theirHostel }] =
      await sql`select id from public.hostels where owner_id = ${stranger.id}`;
    const theirs = await fees.resident(theirHostel);
    const { data: id } = await send([mine, theirs]);
    expect([...(await sheet(id!)).keys()]).toEqual([mine]);
    expect(await inbox(theirs)).toEqual([]);
  });
});

describe("who can open their own page", () => {
  /** A username, with a password chosen or still to choose. */
  async function account(residentId: string, password: boolean) {
    const made = await staff.client.rpc("create_resident_account", {
      p_resident_id: residentId,
      p_name: `m${randomBytes(4).toString("hex")}`,
    });
    expect(made.error).toBeNull();
    if (!password) return;
    const setup = await staff.client.rpc("resident_account_setup_link", {
      p_resident_id: residentId,
    });
    const { error } = await admin.rpc("resident_finish_setup", {
      p_setup: setup.data!,
      p_password: `Tea-${randomBytes(6).toString("hex")}`,
    });
    expect(error).toBeNull();
  }

  it("counts a link, or sign-in that is on with a password chosen", async () => {
    const due = daysFromToday(3);
    const who = {
      linkOnly: await billed("Link Only", due),
      accountOnly: await billed("Account Only", due),
      both: await billed("Link And Account", due),
      neither: await billed("No Page", due),
      turnedOff: await billed("Turned Off", due),
      noPassword: await billed("No Password", due),
    };
    await account(who.accountOnly, true);
    await account(who.both, true);
    await account(who.turnedOff, true);
    await account(who.noPassword, false);
    await link(who.linkOnly);
    await link(who.both);
    const off = await staff.client.rpc("turn_resident_account", {
      p_resident_id: who.turnedOff,
      p_on: false,
    });
    expect(off.error).toBeNull();

    const expected = {
      linkOnly: true,
      accountOnly: true,
      both: true,
      neither: false,
      turnedOff: false,
      noPassword: false,
    };
    const found = <T>(value: (id: string) => T) =>
      Object.fromEntries(Object.entries(who).map(([key, id]) => [key, value(id)]));

    const list = await people();
    expect(found((resident) => list.get(resident)!.has_page)).toEqual(expected);

    const { data: id, error } = await send(Object.values(who), { body: "Water is off at 4" });
    expect(error).toBeNull();
    const report = await sheet(id!);
    expect(found((resident) => report.get(resident)!.had_page)).toEqual(expected);

    // A phone signed in with the username is told too.
    await sql`
      insert into private.push_subscriptions (endpoint, p256dh, auth, resident_session)
      select ${`https://push.test/${randomUUID()}`}, ${"k".repeat(87)}, ${"a".repeat(22)}, session_hash
        from private.resident_account_sessions where resident_id = ${who.accountOnly}`;
    const push = await admin.rpc("mass_message_push_start", { p_message_id: id! });
    expect(push.error).toBeNull();
    expect(push.data!.map((row) => [row.resident_id, row.token])).toEqual([
      [who.accountOnly, "me"],
    ]);
  });
});
