import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { connectToDatabase } from "../support/db";
import { daysFromToday, feeFixtures } from "../support/fees";
import { createUserFactory, type TestUser } from "../support/supabase";

/** EP-11: who is told what, when it is off, and what happens to a message. */
const PERMISSION_DENIED = "42501";
const { admin, createUser, createHostel, cleanup } = createUserFactory();
const sql = connectToDatabase();
let owner: TestUser;
let staff: TestUser;
let hostelId: string;
const fees = feeFixtures(admin, () => owner);

afterAll(async () => {
  await cleanup();
  await sql.end();
});

beforeAll(async () => {
  owner = await createUser({ fullName: "Message Owner" });
  hostelId = (await createHostel(owner.id, { name: "Message PG" })).id;
  staff = await createUser({ fullName: "Warden", profile: { role: "staff", hostel_id: hostelId } });
});

const settings = (values: Record<string, unknown>) =>
  owner.client.from("message_settings").upsert({ hostel_id: hostelId, ...values });

const remind = () => sql`select private.queue_fee_reminders()`;

async function messages(residentId: string) {
  const { data, error } = await admin
    .from("sms_outbox")
    .select("id, kind, variables, cancelled_at")
    .eq("resident_id", residentId)
    .order("created_at");
  expect(error).toBeNull();
  return data!;
}

/** A resident whose single invoice is due on `dueDate`. */
async function billed(dueDate: string) {
  const residentId = await fees.billedResident(hostelId, 800000);
  const { data: hostelMonth } = await admin
    .from("allocations")
    .select("start_date")
    .eq("resident_id", residentId)
    .single();
  await fees.generate(hostelId, hostelMonth!.start_date);
  const { data: invoice } = await admin
    .from("invoices")
    .select("id, amount")
    .eq("resident_id", residentId)
    .single();
  await sql`set session_replication_role = replica`;
  await sql`update public.invoices set due_date = ${dueDate},
              period_month = date_trunc('month', ${dueDate}::date) where id = ${invoice!.id}`;
  await sql`set session_replication_role = origin`;
  return { residentId, invoiceId: invoice!.id, amount: invoice!.amount };
}

const pay = (invoiceId: string, amount: number) =>
  owner.client.from("payments").insert({
    hostel_id: hostelId,
    invoice_id: invoiceId,
    amount,
    paid_at: daysFromToday(0),
    mode: "cash",
  });

describe("settings", () => {
  it("are the owner's to change and the staff's to read", async () => {
    expect((await settings({ fee_reminders: false })).error).toBeNull();
    const denied = await staff.client
      .from("message_settings")
      .insert({ hostel_id: hostelId, receipts: true });
    expect(denied.error?.code).toBe(PERMISSION_DENIED);
    const read = await staff.client.from("message_settings").select("receipts");
    expect(read.data).toEqual([{ receipts: false }]);
  });
});

describe("fee reminders", () => {
  it("send nothing until they are turned on", async () => {
    await settings({ fee_reminders: false });
    const { residentId } = await billed(daysFromToday(2));
    await remind();
    expect(await messages(residentId)).toEqual([]);
  });

  it("go out once before the due date, and are cancelled by the payment", async () => {
    await settings({ fee_reminders: true, remind_days_before: 3 });
    const { residentId, invoiceId, amount } = await billed(daysFromToday(3));
    await remind();
    await remind();
    const [message, ...others] = await messages(residentId);
    expect(others).toEqual([]);
    expect(message.kind).toBe("fee_due");
    expect(message.variables[0]).toBe(`Rs ${amount / 100}`);

    expect((await pay(invoiceId, amount)).error).toBeNull();
    expect((await messages(residentId))[0].cancelled_at).not.toBeNull();
  });

  it("repeat while overdue, no more often than asked and up to the limit", async () => {
    await settings({ fee_reminders: true, overdue_every_days: 7, overdue_max: 2 });
    const { residentId } = await billed(daysFromToday(-30));
    const age = (days: number) =>
      sql`update public.sms_outbox set created_at = created_at - ${`${days} days`}::interval,
            dedupe_key = dedupe_key || ':' || id where resident_id = ${residentId}`;
    await remind();
    await remind();
    expect(await messages(residentId)).toHaveLength(1);
    await age(6);
    await remind();
    expect(await messages(residentId)).toHaveLength(1);
    await age(1);
    await remind();
    expect(await messages(residentId)).toHaveLength(2);
    await age(8);
    await remind();
    expect(await messages(residentId)).toHaveLength(2);
  });
});

describe("receipts", () => {
  it("name the amount, the receipt and what is left", async () => {
    await settings({ receipts: true });
    const { residentId, invoiceId, amount } = await billed(daysFromToday(10));
    expect((await pay(invoiceId, 100000)).error).toBeNull();
    const receipt = (await messages(residentId)).find((m) => m.kind === "payment_receipt");
    expect(receipt?.variables[0]).toBe("Rs 1000");
    expect(receipt?.variables[1]).toBe("Message PG");
    expect(receipt?.variables[3]).toBe(`Rs ${(amount - 100000) / 100}`);
  });
});

describe("bed changes", () => {
  it("tell the resident, and the owner only when staff did it", async () => {
    await settings({ stay_messages: true, owner_stay_emails: true });
    const emails = async () =>
      (
        await admin
          .from("email_outbox")
          .select("id", { count: "exact", head: true })
          .eq("kind", "stay_notice")
          .eq("to_email", owner.email)
      ).count;
    for (const [user, sent] of [
      [owner, 0],
      [staff, 1],
    ] as const) {
      const residentId = await fees.resident(hostelId);
      const { error } = await user.client.rpc("allocate_bed", {
        p_resident_id: residentId,
        p_bed_id: await fees.bed(hostelId),
        p_start_date: daysFromToday(0),
      });
      expect(error).toBeNull();
      expect((await messages(residentId)).map((m) => m.kind)).toEqual(["stay_started"]);
      expect(await emails()).toBe(sent);
    }
  });
});

describe("the log", () => {
  it("is the owner's alone, hides private links, and can send a failure again", async () => {
    const residentId = await fees.resident(hostelId);
    const { data: failed } = await admin
      .from("sms_outbox")
      .insert({
        hostel_id: hostelId,
        resident_id: residentId,
        to_phone: "9876543210",
        kind: "fee_due",
        variables: ["Rs 1", "x", "y"],
        preview: "test",
        attempts: 5,
        last_error: "The provider refused it",
      })
      .select("id")
      .single();
    expect((await staff.client.from("sms_outbox").select("id")).data).toEqual([]);
    expect((await owner.client.from("sms_outbox").select("variables")).error?.code).toBe(
      PERMISSION_DENIED,
    );
    const retry = (user: TestUser) => user.client.rpc("retry_message", { p_id: failed!.id });
    expect((await retry(staff)).error?.hint).toBe("message_not_retryable");
    expect((await retry(owner)).error).toBeNull();
    const { data } = await owner.client
      .from("sms_outbox")
      .select("attempts, last_error")
      .eq("id", failed!.id)
      .single();
    expect(data).toEqual({ attempts: 0, last_error: null });
    // Waiting for its first try: nothing to retry.
    expect((await retry(owner)).error?.hint).toBe("message_not_retryable");
  });
});

describe("missed complaint targets", () => {
  it("reach the worker at once and the owner an hour later", async () => {
    const { data: worker } = await owner.client
      .from("workers")
      .insert({
        owner_id: owner.id,
        kind: "vendor",
        name: "Ravi",
        phone: "9845011111",
        trades: ["plumber"],
      })
      .select("id")
      .single();
    await owner.client
      .from("worker_hostels")
      .insert({ worker_id: worker!.id, hostel_id: hostelId });
    const { data: category } = await admin
      .from("complaint_categories")
      .select("id")
      .eq("hostel_id", hostelId)
      .eq("name", "Plumbing")
      .single();
    const { data: complaintId } = await owner.client.rpc("raise_complaint", {
      p_hostel_id: hostelId,
      p_category_id: category!.id,
      p_title: "Tap leaking",
      p_area: "Terrace",
    });
    await sql`set session_replication_role = replica`;
    await sql`update public.complaints set worker_id = ${worker!.id},
                created_at = now() - interval '60 days'
               where id = ${complaintId}`;
    await sql`set session_replication_role = origin`;

    const alerted = async () => {
      const { data } = await admin
        .from("complaints")
        .select("escalated_at, owner_alerted_at")
        .eq("id", complaintId!)
        .single();
      return data!;
    };
    await sql`select private.escalate_complaints()`;
    expect((await alerted()).escalated_at).not.toBeNull();
    expect((await alerted()).owner_alerted_at).toBeNull();
    const { data: sms } = await admin
      .from("sms_outbox")
      .select("to_phone")
      .eq("hostel_id", hostelId)
      .eq("kind", "complaint_overdue");
    expect(sms).toEqual([{ to_phone: "9845011111" }]);

    await sql`set session_replication_role = replica`;
    await sql`update public.complaints set escalated_at = now() - interval '61 minutes' where id = ${complaintId}`;
    await sql`set session_replication_role = origin`;
    await sql`select private.escalate_complaints()`;
    expect((await alerted()).owner_alerted_at).not.toBeNull();
  });
});
