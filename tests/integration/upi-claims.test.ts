import { randomInt, randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { connectToDatabase } from "../support/db";
import { daysFromToday, feeFixtures, monthStart } from "../support/fees";
import { anonClient, createUserFactory, type Client, type TestUser } from "../support/supabase";

/**
 * Rent by UPI: a resident says they paid, and only a person who has looked
 * at the bank turns that into a payment.
 */
const PERMISSION_DENIED = "42501";
const RENT = 800000;
const VPA = "sunrise@okaxis";

const { admin, createUser, createHostel, cleanup } = createUserFactory();
const sql = connectToDatabase();
let owner: TestUser;
let staff: TestUser;
let stranger: TestUser;
let hostelId: string;
const fees = feeFixtures(admin, () => owner);

const today = () => daysFromToday(0);
const reference = () => String(randomInt(1e11, 1e12 - 1));

interface Rent {
  upi: { vpa: string; payee_name: string } | null;
  owed: number;
  waiting: number;
  invoices: { open: number }[];
  claims: {
    status: string;
    reference_end: string;
    reject_reason: string | null;
    receipt_number: string | null;
  }[];
}

beforeAll(async () => {
  owner = await createUser({ fullName: "Upi Owner" });
  stranger = await createUser();
  hostelId = (await createHostel(owner.id, { name: "Upi Test PG" })).id;
  await createHostel(stranger.id);
  staff = await createUser({
    fullName: "Upi Warden",
    profile: { role: "staff", hostel_id: hostelId },
  });
  expect((await setUpi(owner.client)).error).toBeNull();
});

afterAll(async () => {
  await cleanup();
  await sql`delete from public.file_deletions where path like ${hostelId + "/%"}`;
  await sql.end();
});

const setUpi = (client: Client, { vpa = VPA, enabled = true } = {}) =>
  client.rpc("set_upi_account", {
    p_hostel_id: hostelId,
    p_vpa: vpa,
    p_payee_name: "SUNRISE PG",
    p_enabled: enabled,
  });

/** A resident with a page of their own who owes `months` months of rent. */
async function tenant(months = 1) {
  await fees.setRate(hostelId, "single", RENT, monthStart(-12));
  const residentId = await fees.resident(hostelId);
  await fees.stay(hostelId, residentId, await fees.bed(hostelId), monthStart(-months));
  for (let i = months; i >= 1; i--) {
    expect((await fees.generate(hostelId, monthStart(-i))).error).toBeNull();
  }
  const { data: token, error } = await staff.client.rpc("resident_link", {
    p_resident_id: residentId,
  });
  expect(error).toBeNull();
  return { residentId, token: token as string };
}

const claim = (
  token: string,
  {
    amount = RENT,
    on = today(),
    ref = reference(),
  }: { amount?: number; on?: string; ref?: string } = {},
  client: Client = admin,
) =>
  client.rpc("resident_home_claim", {
    p_token: token,
    p_amount: amount,
    p_paid_on: on,
    p_reference: ref,
  });

async function claimed(token: string, options: Parameters<typeof claim>[1] = {}) {
  const { data, error } = await claim(token, options);
  expect(error).toBeNull();
  return (data as unknown as { id: string }).id;
}

const confirm = (
  id: string,
  {
    amount = RENT,
    on = today(),
    ref = reference(),
  }: { amount?: number; on?: string; ref?: string } = {},
  client: Client = staff.client,
) =>
  client.rpc("confirm_upi_claim", {
    p_claim_id: id,
    p_amount: amount,
    p_paid_on: on,
    p_reference: ref,
  });

const reject = (id: string, reason: string, client: Client = staff.client) =>
  client.rpc("reject_upi_claim", { p_claim_id: id, p_reason: reason });

async function rent(token: string): Promise<Rent> {
  const { data, error } = await admin.rpc("resident_home", { p_token: token });
  expect(error).toBeNull();
  return (data as unknown as { rent: Rent }).rent;
}

async function owed(residentId: string) {
  const [row] = await sql`select private.resident_owed(${residentId}) as owed`;
  return Number(row.owed);
}

const payments = async (residentId: string) =>
  sql`select p.* from public.payments p join public.invoices i on i.id = p.invoice_id
       where i.resident_id = ${residentId} order by p.created_at, p.number`;

describe("the UPI ID", () => {
  it("is set by the owner only, and every change is kept and warned about", async () => {
    expect((await setUpi(staff.client, { vpa: "mine@okaxis" })).error?.code).toBe(
      PERMISSION_DENIED,
    );
    expect((await setUpi(stranger.client)).error?.code).toBe(PERMISSION_DENIED);
    expect((await setUpi(owner.client, { vpa: "NotAnId" })).error).not.toBeNull();
    expect((await setUpi(owner.client, { vpa: "New@okaxis" })).error).toBeNull();
    expect((await setUpi(owner.client)).error).toBeNull();

    const { data } = await owner.client
      .from("upi_account_changes")
      .select("action, old_vpa, new_vpa, changed_by_name")
      .eq("hostel_id", hostelId)
      .order("created_at");
    expect(data).toEqual([
      { action: "added", old_vpa: null, new_vpa: VPA, changed_by_name: "Upi Owner" },
      { action: "changed", old_vpa: VPA, new_vpa: "new@okaxis", changed_by_name: "Upi Owner" },
      { action: "changed", old_vpa: "new@okaxis", new_vpa: VPA, changed_by_name: "Upi Owner" },
    ]);
    const hidden = await staff.client.from("upi_account_changes").select("id");
    expect(hidden.data).toEqual([]);
    const mails =
      await sql`select subject from public.email_outbox where kind = 'upi_changed' and to_email = ${owner.email}`;
    expect(mails).toHaveLength(3);
  });

  it("cannot be written around the function", async () => {
    const direct = await owner.client
      .from("upi_accounts")
      .update({ vpa: "other@okaxis" })
      .eq("hostel_id", hostelId);
    expect(direct.error?.code).toBe(PERMISSION_DENIED);
    const forged = await staff.client
      .from("upi_claims")
      .update({ status: "confirmed" })
      .neq("id", randomUUID());
    expect(forged.error?.code).toBe(PERMISSION_DENIED);
  });
});

describe("a resident says they paid", () => {
  it("shows what is owed and only the end of a reference", async () => {
    const { token } = await tenant();
    expect(await rent(token)).toMatchObject({
      upi: { vpa: VPA, payee_name: "SUNRISE PG" },
      owed: RENT,
      waiting: 0,
      invoices: [{ open: RENT }],
      claims: [],
    });
    await claimed(token, { ref: "412345678901" });
    const after = await rent(token);
    expect(after.waiting).toBe(RENT);
    expect(after.claims).toMatchObject([{ status: "waiting", reference_end: "8901" }]);
    expect(JSON.stringify(after)).not.toContain("412345678901");
  });

  it("is refused for a bad reference, date, amount or link", async () => {
    const { token } = await tenant();
    expect((await claim(token, { ref: "123" })).error?.hint).toBe("claim_reference");
    expect((await claim(token, { on: daysFromToday(1) })).error?.hint).toBe("claim_date");
    expect((await claim(token, { on: daysFromToday(-31) })).error?.hint).toBe("claim_date");
    expect((await claim(token, { amount: 99 })).error?.hint).toBe("claim_amount");
    const tooMuch = await claim(token, { amount: RENT + 100 });
    expect(tooMuch.error).toMatchObject({ hint: "claim_amount", details: String(RENT) });
    expect((await claim("0".repeat(48))).error?.hint).toBe("resident_link");
    expect((await claim(token, { amount: RENT / 2 })).error).toBeNull();
    // The rest is all that can still be claimed.
    expect((await claim(token, { amount: RENT })).error?.hint).toBe("claim_amount");
  });

  it("needs no reference, and still counts two taps once", async () => {
    const { token, residentId } = await tenant(2);
    const send = (amount: number) =>
      admin.rpc("resident_home_claim", { p_token: token, p_amount: amount, p_paid_on: today() });
    const results = await Promise.all([send(RENT), send(RENT)]);
    expect(results.filter((r) => r.error === null)).toHaveLength(1);
    expect(results.find((r) => r.error)?.error?.hint).toBe("claim_reference_used");
    // Another amount is another payment.
    expect((await send(100)).error).toBeNull();

    const { id } = results.find((r) => r.error === null)!.data as unknown as { id: string };
    const confirmed = await staff.client.rpc("confirm_upi_claim", {
      p_claim_id: id,
      p_amount: RENT,
      p_paid_on: today(),
    });
    expect(confirmed.error).toBeNull();
    const { data } = await admin
      .from("payments")
      .select("amount, mode, reference, invoices!inner(resident_id)")
      .eq("invoices.resident_id", residentId);
    expect(data).toMatchObject([{ amount: RENT, mode: "upi", reference: null }]);
  });

  it("keeps the reference of a payment sent with one", async () => {
    const { token } = await tenant();
    const ref = reference();
    const id = await claimed(token, { ref });
    const { error } = await staff.client.rpc("confirm_upi_claim", {
      p_claim_id: id,
      p_amount: RENT,
      p_paid_on: today(),
    });
    expect(error).toBeNull();
    const { data } = await admin.from("payments").select("amount").eq("reference", ref);
    expect(data).toEqual([{ amount: RENT }]);
  });

  it("works while complaints are off, and stops while UPI is off", async () => {
    const { token } = await tenant();
    const reporting = (on: boolean) =>
      owner.client.from("hostels").update({ resident_complaints_enabled: on }).eq("id", hostelId);
    await reporting(false);
    const paid = await claim(token, { amount: 100 });
    await reporting(true);
    expect(paid.error).toBeNull();

    await setUpi(owner.client, { enabled: false });
    const refused = await claim(token, { amount: 100 });
    const page = await rent(token);
    await setUpi(owner.client);
    expect(refused.error?.hint).toBe("upi_off");
    expect(page.upi).toBeNull();
  });

  it("counts two taps once", async () => {
    const { token, residentId } = await tenant(2);
    const ref = reference();
    const results = await Promise.all([claim(token, { ref }), claim(token, { ref })]);
    expect(results.filter((r) => r.error === null)).toHaveLength(1);
    expect(results.find((r) => r.error)?.error?.hint).toBe("claim_reference_used");
    const { data } = await admin.from("upi_claims").select("id").eq("resident_id", residentId);
    expect(data).toHaveLength(1);
  });

  it("is refused when staff already typed the payment in", async () => {
    const { token, residentId } = await tenant(2);
    const invoice = await fees.invoiceFor(residentId, monthStart(-2));
    await staff.client.rpc("record_payment", {
      p_invoice_id: invoice!.id,
      p_amount: RENT,
      p_paid_at: today(),
      p_mode: "upi",
      p_reference: "UPI 5123 4567 8901",
    });
    expect((await claim(token, { ref: "512345678901" })).error?.hint).toBe("claim_reference_used");
  });

  it("stops at five in a day", async () => {
    const { token } = await tenant();
    for (let i = 0; i < 5; i++) await claimed(token, { amount: 100 });
    expect((await claim(token, { amount: 100 })).error?.hint).toBe("claim_limit");
  });

  it("cannot be done by a signed-in user or without a login", async () => {
    const { token } = await tenant();
    for (const client of [owner.client, staff.client, anonClient()]) {
      expect((await claim(token, {}, client)).error?.code).toBe(PERMISSION_DENIED);
    }
  });

  it("keeps one screenshot per claim, in its own folder", async () => {
    const { token } = await tenant();
    const id = await claimed(token);
    const attach = (path: string) =>
      admin.rpc("resident_home_claim_proof", {
        p_token: token,
        p_claim_id: id,
        p_path: path,
        p_sha256: "a".repeat(64),
      });
    expect((await attach(`${hostelId}/${randomUUID()}/x.png`)).error).not.toBeNull();
    expect((await attach(`${hostelId}/${id}/x.png`)).error).toBeNull();
    expect((await attach(`${hostelId}/${id}/y.png`)).error).not.toBeNull();
  });
});

describe("the hostel decides", () => {
  it("makes the payment only on Received, with a receipt and the right name", async () => {
    const { token, residentId } = await tenant();
    const id = await claimed(token);
    const collected = async () => {
      const [row] =
        await sql`select coalesce(sum(amount), 0) as total from public.payments where hostel_id = ${hostelId} and voided_at is null`;
      return Number(row.total);
    };
    const before = await collected();
    expect(await payments(residentId)).toHaveLength(0);
    expect(await owed(residentId)).toBe(RENT);

    const ref = reference();
    expect((await confirm(id, { ref })).error).toBeNull();
    expect(await collected()).toBe(before + RENT);
    const [payment] = await payments(residentId);
    expect(payment).toMatchObject({
      amount: RENT,
      mode: "upi",
      reference: ref,
      recorded_by: staff.id,
    });
    const page = await rent(token);
    expect(page.owed).toBe(0);
    expect(page.claims).toMatchObject([{ status: "confirmed", receipt_number: payment.number }]);
  });

  it("makes one payment when two people confirm at once", async () => {
    const { token, residentId } = await tenant();
    const id = await claimed(token);
    const results = await Promise.all([confirm(id), confirm(id, {}, owner.client)]);
    expect(results.filter((r) => r.error === null)).toHaveLength(1);
    expect(results.find((r) => r.error)?.error?.hint).toBe("claim_decided");
    expect(await payments(residentId)).toHaveLength(1);
    expect((await reject(id, "Changed my mind")).error?.hint).toBe("claim_decided");
  });

  it("pays two months from one transfer, oldest first", async () => {
    const { token, residentId } = await tenant(2);
    const id = await claimed(token, { amount: RENT * 2 });
    expect((await confirm(id, { amount: RENT * 2 })).error).toBeNull();
    expect(await owed(residentId)).toBe(0);
  });

  it("records what the bank shows when that differs", async () => {
    const { token, residentId } = await tenant();
    const id = await claimed(token);
    expect((await confirm(id, { amount: RENT / 2, on: daysFromToday(-1) })).error).toBeNull();
    expect(await owed(residentId)).toBe(RENT / 2);
    expect((await payments(residentId))[0].amount).toBe(RENT / 2);
  });

  it("keeps the money as credit when the invoice was paid meanwhile", async () => {
    const { token, residentId } = await tenant();
    const id = await claimed(token);
    const invoice = await fees.invoiceFor(residentId, monthStart(-1));
    await staff.client.rpc("record_payment", {
      p_invoice_id: invoice!.id,
      p_amount: RENT,
      p_paid_at: today(),
      p_mode: "cash",
    });
    const { data, error } = await confirm(id);
    expect(error).toBeNull();
    expect(data).toMatchObject({ payment_id: null, extra: RENT });
    const credit =
      await sql`select amount from public.resident_credit where resident_id = ${residentId} and kind = 'received'`;
    expect(credit.map((row) => row.amount)).toEqual([RENT]);
  });

  it("checks the date, amount and reference again", async () => {
    const { token } = await tenant();
    const used = reference();
    const first = await claimed(token, { amount: 100, ref: used });
    const id = await claimed(token, { amount: 200 });
    expect((await confirm(id, { on: daysFromToday(1) })).error?.hint).toBe("payment_future");
    expect((await confirm(id, { amount: 0 })).error?.hint).toBe("payment_amount");
    expect((await confirm(id, { ref: "12" })).error?.hint).toBe("claim_reference");
    expect((await confirm(id, { ref: used })).error?.hint).toBe("claim_reference_used");
    expect((await confirm(first, { amount: 100, ref: used })).error).toBeNull();
  });

  it("lets a voided payment's reference be used again", async () => {
    const { token, residentId } = await tenant();
    const ref = reference();
    expect((await confirm(await claimed(token, { ref }), { ref })).error).toBeNull();
    const [payment] = await payments(residentId);
    const voided = await owner.client
      .from("payments")
      .update({ void_reason: "Wrong resident" })
      .eq("id", payment.id)
      .select("id");
    expect(voided.error).toBeNull();
    expect((await claim(token, { ref })).error).toBeNull();
  });

  it("tells the resident why it was not received, and they can send it again", async () => {
    const { token, residentId } = await tenant();
    const ref = reference();
    const id = await claimed(token, { ref });
    expect((await reject(id, " ")).error?.hint).toBe("claim_reason");
    expect((await reject(id, "The reference is wrong")).error).toBeNull();
    expect((await rent(token)).claims).toMatchObject([
      { status: "rejected", reject_reason: "The reference is wrong" },
    ]);
    expect(await payments(residentId)).toHaveLength(0);
    expect((await claim(token, { ref })).error).toBeNull();
  });

  it("still decides a claim after the resident has left", async () => {
    const { token, residentId } = await tenant();
    const id = await claimed(token);
    await sql`update public.allocations set end_date = ${daysFromToday(-1)}, vacate_reason = 'moved_out' where resident_id = ${residentId}`;
    expect((await claim(token, { amount: 100 })).error?.hint).toBe("resident_link");
    expect((await confirm(id)).error).toBeNull();
  });

  it("shows and allows nothing to another hostel", async () => {
    const { token } = await tenant();
    const id = await claimed(token);
    const seen = await stranger.client.from("upi_claims").select("id").eq("id", id);
    expect(seen.data).toEqual([]);
    expect((await confirm(id, {}, stranger.client)).error?.code).toBe(PERMISSION_DENIED);
    expect((await reject(id, "Not mine", stranger.client)).error?.code).toBe(PERMISSION_DENIED);
    expect((await confirm(randomUUID(), {}, stranger.client)).error?.code).toBe(PERMISSION_DENIED);
  });
});

describe("while a claim waits", () => {
  it("holds a late fee back for three days", async () => {
    const { token, residentId } = await tenant();
    await sql`insert into public.late_fee_rules (hostel_id, kind, amount, grace_days, active)
              values (${hostelId}, 'fixed', 5000, 0, true)
              on conflict (hostel_id) do update set active = true`;
    const lateFees = async () => {
      await sql`select private.apply_late_fees(${hostelId})`;
      return sql`select id from public.resident_charges where resident_id = ${residentId} and kind = 'late_fee'`;
    };
    const id = await claimed(token);
    expect(await lateFees()).toHaveLength(0);
    await sql`update public.upi_claims set created_at = now() - interval '4 days' where id = ${id}`;
    const fee = await lateFees();
    await sql`update public.late_fee_rules set active = false where hostel_id = ${hostelId}`;
    expect(fee).toHaveLength(1);
  });

  it("sends no reminder for money already claimed, until it is rejected", async () => {
    const { token, residentId } = await tenant();
    await sql`insert into public.message_settings (hostel_id, fee_reminders) values (${hostelId}, true)
              on conflict (hostel_id) do update set fee_reminders = true`;
    const reminders = async () => {
      await sql`select private.queue_fee_reminders()`;
      return sql`select id from public.sms_outbox where resident_id = ${residentId} and kind in ('fee_due', 'fee_overdue') and cancelled_at is null`;
    };
    const id = await claimed(token);
    expect(await reminders()).toHaveLength(0);
    await reject(id, "The money has not reached our account");
    const sent = await reminders();
    await sql`update public.message_settings set fee_reminders = false where hostel_id = ${hostelId}`;
    expect(sent).toHaveLength(1);
  });
});

describe("the screenshots", () => {
  async function withProof() {
    const { token, residentId } = await tenant();
    const id = await claimed(token);
    const path = `${hostelId}/${id}/proof.png`;
    await admin.rpc("resident_home_claim_proof", {
      p_token: token,
      p_claim_id: id,
      p_path: path,
      p_sha256: "b".repeat(64),
    });
    return { id, path, residentId };
  }
  const queued = (path: string) =>
    sql`select bucket from public.file_deletions where path = ${path}`;

  it("are queued for deletion 90 days after the decision", async () => {
    const { id, path } = await withProof();
    await confirm(id);
    await sql`select private.purge_payment_proofs()`;
    expect(await queued(path)).toHaveLength(0);
    await sql`update public.upi_claims set decided_at = now() - interval '91 days' where id = ${id}`;
    await sql`select private.purge_payment_proofs()`;
    expect(await queued(path)).toMatchObject([{ bucket: "payment-proofs" }]);
    const [row] = await sql`select proof_path, status from public.upi_claims where id = ${id}`;
    expect(row).toMatchObject({ proof_path: null, status: "confirmed" });
  });

  it("go with the claim when the resident is erased; the payment stays", async () => {
    const { id, path, residentId } = await withProof();
    await confirm(id);
    await sql`update public.residents set erased_at = now() where id = ${residentId}`;
    expect(await queued(path)).toHaveLength(1);
    expect(await sql`select id from public.upi_claims where id = ${id}`).toHaveLength(0);
    expect(await payments(residentId)).toHaveLength(1);
  });

  it("cannot be read or queued by a signed-in user", async () => {
    const { error } = await owner.client.from("file_deletions").select("id");
    expect(error?.code).toBe(PERMISSION_DENIED);
  });
});

it("puts the UPI ID and claims in the owner's export", async () => {
  const { data, error } = await owner.client.rpc("export_hostel_data", { p_hostel_id: hostelId });
  expect(error).toBeNull();
  const dump = data as unknown as Record<string, unknown[]>;
  expect(dump.upi_account).toMatchObject({ vpa: VPA });
  expect(dump.upi_account_changes.length).toBeGreaterThan(0);
  expect(dump.upi_claims.length).toBeGreaterThan(0);
});
