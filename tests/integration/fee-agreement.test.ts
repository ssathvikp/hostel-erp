import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getOwedByResident } from "@/features/dashboard/queries";
import { residentFeeStatus, type ResidentFeeStatus } from "@/features/fees/options";
import {
  getFeeList,
  getBillExceptions,
  getFeeSummary,
  getInvoice,
  getResidentBalance,
  getResidentFeeStatuses,
  getResidentInvoices,
  getUnbilledResidentIds,
  getUnbilledResidents,
  getWaitingCharges,
} from "@/features/fees/queries";
import { markOf } from "@/features/occupancy/marks";
import { todayIst } from "@/lib/validation";

import { connectToDatabase } from "../support/db";
import { dayOf, daysIn, feeFixtures, monthStart } from "../support/fees";
import { anonClient, createUserFactory, type TestUser } from "../support/supabase";

/**
 * One hostel with every way a bill can be paid, part paid or not paid, and
 * proof that each screen and report gives the same answer about it.
 */
const { admin, createUser, createHostel, cleanup } = createUserFactory();
const sql = connectToDatabase();

const RENT = 800000;
const before = monthStart(-2);
const last = monthStart(-1);
const thisMonth = monthStart(0);
const today = todayIst();

let owner: TestUser;
let staff: TestUser;
let hostelId: string;
const fees = feeFixtures(admin, () => owner);

afterAll(async () => {
  await cleanup();
  await sql`delete from public.file_deletions where path like ${hostelId + "/%"}`;
  await sql.end();
});

interface Expected {
  billed: number;
  paid: number;
  status: ResidentFeeStatus;
  /** Part of what is pending that a cheque not yet cleared would cover. */
  cheque?: number;
}

/**
 * Worked out by hand, in paise. Nobody is billed for this month yet, so those
 * who have paid everything so far and still hold a bed are "none", not "paid".
 */
const EXPECTED = {
  cash: { billed: RENT, paid: RENT, status: "none" },
  partPaid: { billed: RENT, paid: 300000, status: "partial" },
  unpaid: { billed: RENT, paid: 0, status: "due" },
  paymentVoided: { billed: RENT, paid: 0, status: "due" },
  billVoided: { billed: 0, paid: 0, status: "none" },
  chequeWaiting: { billed: RENT, paid: 0, status: "due", cheque: RENT },
  chequeCleared: { billed: RENT, paid: RENT, status: "none" },
  chequeBounced: { billed: RENT, paid: 0, status: "due" },
  claimWaiting: { billed: RENT, paid: 0, status: "due" },
  claimConfirmed: { billed: RENT, paid: 350000, status: "partial" },
  claimRefused: { billed: RENT, paid: 0, status: "due" },
  // 10,000 in advance: the first month in full, 2,000 towards the second.
  advance: { billed: 2 * RENT, paid: 1000000, status: "partial" },
  // 9,000 handed over for 8,000: the rest waits as credit.
  overpaid: { billed: RENT, paid: RENT, status: "none" },
  // Left: 500 kept for cleaning, the month's rent taken, the rest returned.
  deposit: { billed: RENT, paid: RENT, status: "paid" },
  discounted: { billed: 720000, paid: 720000, status: "none" },
  free: { billed: 0, paid: 0, status: "none" },
  // First month paid late, second unpaid, and the late fee on a bill of its
  // own: nothing has been paid on the bills still open.
  lateFee: { billed: 2 * RENT + 20000, paid: RENT, status: "due" },
  electricity: { billed: 2 * RENT + 10000, paid: 2 * RENT + 10000, status: "none" },
  neverStayed: { billed: 0, paid: 0, status: "none" },
} satisfies Record<string, Expected>;

type Name = keyof typeof EXPECTED;
const NAMES = Object.keys(EXPECTED) as Name[];
const expected = (name: Name): Expected => EXPECTED[name];
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

const BILLED = sum(NAMES.map((name) => expected(name).billed));
const PAID = sum(NAMES.map((name) => expected(name).paid));
const PENDING = BILLED - PAID;
/** Cash, UPI and cleared cheques for bills, and 10,000 and 1,000 ahead of any bill. */
const COLLECTED = 7280000;
const FROM_DEPOSIT = RENT;
const UNUSED_CREDIT = 100000;

const ids = {} as Record<Name, string>;

const ok = <T extends { error: unknown }>(result: T): T => {
  expect(result.error).toBeNull();
  return result;
};

async function pay(name: Name, amount: number, month = last) {
  const invoice = await fees.invoiceFor(ids[name], month);
  const { data } = ok(
    await staff.client.rpc("record_payment", {
      p_invoice_id: invoice!.id,
      p_amount: amount,
      p_paid_at: today,
      p_mode: "cash",
    }),
  );
  return (data as { payment_id: string }).payment_id;
}

async function cheque(name: Name) {
  const invoice = await fees.invoiceFor(ids[name], last);
  const { data } = ok(
    await staff.client.rpc("record_cheque", {
      p_invoice_id: invoice!.id,
      p_amount: RENT,
      p_paid_at: today,
      p_cheque_number: "004512",
      p_bank: "Canara Bank",
    }),
  );
  return data!;
}

async function claim(name: Name, amount: number) {
  const link = ok(await staff.client.rpc("resident_link", { p_resident_id: ids[name] }));
  const { data } = ok(
    await admin.rpc("resident_home_claim", {
      p_token: link.data as string,
      p_amount: amount,
      p_paid_on: today,
    }),
  );
  return (data as unknown as { id: string }).id;
}

beforeAll(async () => {
  owner = await createUser({ fullName: "Agreement Owner" });
  hostelId = (await createHostel(owner.id)).id;
  staff = await createUser({ profile: { role: "staff", hostel_id: hostelId } });
  ok(await fees.setRate(hostelId, "single", RENT, monthStart(-12)));

  const since: Partial<Record<Name, string>> = {
    advance: before,
    lateFee: before,
    electricity: before,
  };
  const beds = {} as Record<Name, string>;
  for (const name of NAMES) {
    ids[name] = await fees.resident(hostelId, { full_name: name });
    if (name === "neverStayed") continue;
    beds[name] = await fees.bed(hostelId);
    await fees.stay(hostelId, ids[name], beds[name], since[name] ?? last, {
      end: name === "deposit" ? dayOf(last, daysIn(last)) : null,
    });
  }
  for (const [name, percent] of [
    ["discounted", 10],
    ["free", 100],
  ] as const) {
    ok(
      await owner.client.from("discounts").insert({
        hostel_id: hostelId,
        resident_id: ids[name],
        reason: "Agreed",
        percent,
        from_month: last,
      }),
    );
  }
  ok(
    await staff.client.rpc("record_advance", {
      p_resident_id: ids.advance,
      p_amount: 1000000,
      p_paid_at: today,
      p_mode: "upi",
    }),
  );

  // The first month: one late, one with a meter to read.
  expect((await fees.generate(hostelId, before)).summary?.created).toBe(3);
  await pay("electricity", RENT, before);
  ok(
    await owner.client
      .from("late_fee_rules")
      .insert({ hostel_id: hostelId, grace_days: 0, kind: "fixed", amount: 20000 }),
  );
  expect((await owner.client.rpc("apply_late_fees", { p_hostel_id: hostelId })).data).toBe(1);
  ok(await owner.client.rpc("bill_pending_charges", { p_resident_id: ids.lateFee }));
  await pay("lateFee", RENT, before);
  ok(await owner.client.from("electricity_rates").insert({ hostel_id: hostelId, unit_rate: 1000 }));
  const { data: meterBed } = await admin
    .from("beds")
    .select("room_id")
    .eq("id", beds.electricity)
    .single();
  ok(
    await owner.client.rpc("record_meter_reading", {
      p_room_id: meterBed!.room_id,
      p_period_month: before,
      p_opening: 100,
      p_closing: 110,
    }),
  );

  // The second month, for everyone.
  expect((await fees.generate(hostelId, last)).error).toBeNull();

  await pay("cash", RENT);
  await pay("partPaid", 300000);
  await pay("overpaid", 900000);
  await pay("discounted", 720000);
  await pay("electricity", RENT + 10000);
  const mistake = await pay("paymentVoided", 500000);
  ok(
    await owner.client.from("payments").update({ void_reason: "Wrong resident" }).eq("id", mistake),
  );
  const wrongBill = await fees.invoiceFor(ids.billVoided, last);
  ok(
    await owner.client
      .from("invoices")
      .update({ status: "void", void_reason: "Wrong rent" })
      .eq("id", wrongBill!.id),
  );

  await cheque("chequeWaiting");
  ok(
    await owner.client
      .from("payments")
      .update({ cleared_on: today })
      .eq("id", await cheque("chequeCleared")),
  );
  ok(
    await owner.client.rpc("bounce_cheque", {
      p_payment_id: await cheque("chequeBounced"),
      p_reason: "Insufficient funds",
      p_charge: 50000,
    }),
  );

  ok(
    await owner.client.rpc("set_upi_account", {
      p_hostel_id: hostelId,
      p_vpa: "sunrise@okaxis",
      p_payee_name: "AGREEMENT PG",
      p_enabled: true,
    }),
  );
  await claim("claimWaiting", RENT);
  ok(
    await staff.client.rpc("confirm_upi_claim", {
      p_claim_id: await claim("claimConfirmed", 350000),
      p_amount: 350000,
      p_paid_on: today,
    }),
  );
  ok(
    await staff.client.rpc("reject_upi_claim", {
      p_claim_id: await claim("claimRefused", RENT),
      p_reason: "Not in the bank",
    }),
  );

  ok(
    await staff.client.rpc("record_deposit", {
      p_resident_id: ids.deposit,
      p_amount: 1000000,
      p_paid_at: today,
      p_mode: "cash",
    }),
  );
  ok(
    await owner.client.rpc("settle_resident", {
      p_resident_id: ids.deposit,
      p_deductions: [{ amount: 50000, reason: "Cleaning" }],
      p_use_deposit: true,
      p_refund_mode: "cash",
    }),
  );
}, 120_000);

describe("each resident", () => {
  it.each(NAMES)("%s: status, totals, bills and payments agree", async (name) => {
    const want = expected(name);
    const balance = await getResidentBalance(staff.client, hostelId, ids[name]);
    expect(balance).toMatchObject({
      invoiced: want.billed,
      paid: want.paid,
      outstanding: want.billed - want.paid,
      advance: name === "overpaid" ? UNUSED_CREDIT : 0,
    });

    const [bills, unbilled] = await Promise.all([
      getResidentInvoices(staff.client, hostelId, ids[name]),
      getUnbilledResidentIds(staff.client, hostelId, [ids[name]]),
    ]);
    expect(residentFeeStatus(bills, unbilled.has(ids[name]))).toBe(want.status);
    const issued = bills.filter((bill) => bill.status === "issued");
    expect(sum(issued.map((bill) => bill.amount))).toBe(want.billed);
    expect(sum(issued.map((bill) => bill.pendingCheques))).toBe(want.cheque ?? 0);

    for (const bill of bills) {
      // The invoice's own page and its print view read this.
      const page = (await getInvoice(staff.client, hostelId, bill.id))!;
      expect(page).toMatchObject({
        amount: bill.amount,
        paid: bill.paid,
        balance: bill.balance,
        payments: bill.payments,
      });
      expect(sum(page.lines.map((line) => line.amount))).toBe(bill.amount);
      const counted = bill.payments.filter(
        (payment) => !payment.voidedAt && (!payment.cheque || payment.cheque.clearedOn),
      );
      expect(sum(counted.map((payment) => payment.amount))).toBe(bill.paid);
      expect(bill.balance).toBe(bill.status === "void" ? 0 : bill.amount - bill.paid);
    }

    // What the resident is asked for on their own page.
    const [row] = await sql`select private.resident_owed(${ids[name]}) as owed`;
    expect(Number(row.owed)).toBe(want.billed - want.paid - (want.cheque ?? 0));
    const { data: settlement } = await owner.client.rpc("settlement_preview", {
      p_resident_id: ids[name],
    });
    expect(settlement).toMatchObject({ dues: want.billed - want.paid });
  });

  it("has the same status in a list, however many are asked for", async () => {
    const strangers = Array.from({ length: 400 }, () => randomUUID());
    const statuses = await getResidentFeeStatuses(staff.client, hostelId, [
      ...strangers,
      ...NAMES.map((name) => ids[name]),
    ]);
    expect(Object.fromEntries(NAMES.map((name) => [name, statuses.get(ids[name])]))).toEqual(
      Object.fromEntries(NAMES.map((name) => [name, expected(name).status])),
    );
    expect(statuses.get(strangers[0])).toBe("none");
    expect(statuses.size).toBe(400 + NAMES.length);
  });

  it("keeps voided and bounced payments in the history", async () => {
    const [voided] = await getResidentInvoices(staff.client, hostelId, ids.paymentVoided);
    expect(voided.payments).toMatchObject([{ amount: 500000, voidReason: "Wrong resident" }]);
    const [bounced] = await getResidentInvoices(staff.client, hostelId, ids.chequeBounced);
    expect(bounced.payments).toMatchObject([
      { amount: RENT, voidReason: "Insufficient funds", cheque: { bounced: true } },
    ]);
  });
});

describe("the hostel", () => {
  const money = async (from: string, to: string) =>
    ok(
      await owner.client.rpc("dashboard_money", {
        p_hostel_id: hostelId,
        p_from: from,
        p_to: to,
      }),
    ).data![0];

  it("has the same Paid and Pending on Fees, its lists, the dashboard and the reports", async () => {
    const summary = await getFeeSummary(staff.client, hostelId);
    expect(summary.paid.amount).toBe(PAID);
    expect(summary.pending.amount).toBe(PENDING);

    for (const status of ["paid", "pending"] as const) {
      const list = (await getFeeList(staff.client, hostelId, { status, roomIds: null, page: 1 }))!;
      expect(list.total).toBe(list.rows.length);
      expect(list.total).toBe(summary[status].invoices);
      expect(sum(list.rows.map((row) => (status === "paid" ? row.paid : row.balance)))).toBe(
        summary[status].amount,
      );
    }

    const dashboard = await money(monthStart(-12), today);
    expect(dashboard).toMatchObject({
      billed: BILLED,
      outstanding: PENDING,
      collected: COLLECTED,
      deposits_held: 0,
    });

    const { data: ageing } = await owner.client.rpc("dues_ageing", { p_hostel_id: hostelId });
    const dues = ageing as unknown as {
      total: number;
      residents: { resident_id: string; total: number }[];
    };
    expect(dues.total).toBe(PENDING);
    expect(new Map(dues.residents.map((row) => [row.resident_id, row.total]))).toEqual(
      new Map(
        NAMES.map(
          (name) => [ids[name], expected(name).billed - expected(name).paid] as const,
        ).filter(([, pending]) => pending > 0),
      ),
    );

    const { data: collections } = await owner.client.rpc("collections_report", {
      p_hostel_id: hostelId,
      p_from: monthStart(-12),
      p_to: today,
    });
    expect(collections).toMatchObject({ total: COLLECTED, deposits: { amount: 1000000 } });

    const { data: branches } = await owner.client.rpc("branch_report", {
      p_from: monthStart(-12),
      p_to: today,
    });
    expect(branches!.find((row) => row.hostel_id === hostelId)).toMatchObject({
      billed: BILLED,
      collected: COLLECTED,
      outstanding: PENDING,
    });
  });

  it("has the same totals in the downloaded fee register", async () => {
    const rows: string[][] = [];
    for (const month of [before, last, thisMonth]) {
      const { data } = ok(
        await owner.client.rpc("fee_register_csv", { p_hostel_id: hostelId, p_month: month }),
      );
      rows.push(
        ...data!
          .trim()
          .split("\n")
          .slice(1)
          .map((line) =>
            line
              .match(/("([^"]|"")*"|[^,]*)(,|$)/g)!
              .map((cell) => cell.replace(/,$/, "").replace(/^"|"$/g, "")),
          ),
      );
    }
    const total = (record: string, status: RegExp) =>
      Math.round(
        sum(
          rows
            .filter((row) => row[0] === record && status.test(row[8]))
            .map((row) => Number(row[7]) * 100),
        ),
      );
    expect(total("Invoice", /^Issued/)).toBe(BILLED);
    expect(total("Invoice line", /^Issued/)).toBe(BILLED);
    const received = total("Payment", /^(Received|Cleared)/);
    expect(received + total("Credit received", /./)).toBe(COLLECTED);
    expect(
      received + total("Paid from credit", /^Received/) + total("Paid from deposit", /^Received/),
    ).toBe(PAID);
  });

  it("lists what the next bills will add, and whose bills are less than usual", async () => {
    const waiting = await getWaitingCharges(staff.client, hostelId, 1);
    expect(waiting).toMatchObject({
      total: 1,
      rows: [{ residentId: ids.chequeBounced, amount: 50000 }],
    });
    expect(await getWaitingCharges(staff.client, hostelId, 2)).toBeNull();
    const { discounts, excused } = await getBillExceptions(staff.client, hostelId);
    expect(new Set(discounts.map((discount) => discount.residentId))).toEqual(
      new Set([ids.discounted, ids.free]),
    );
    expect(excused).toEqual([]);
  });

  it("counts no rupee twice: Paid is what was collected, less unused credit, plus deposits used", () => {
    expect(PAID).toBe(COLLECTED - UNUSED_CREDIT + FROM_DEPOSIT);
  });

  it("counts an advance when it arrives and not again when it pays a bill", async () => {
    const own = (await createHostel(owner.id)).id;
    const read = async () => {
      const { data } = await owner.client.rpc("dashboard_money", {
        p_hostel_id: own,
        p_from: monthStart(-12),
        p_to: today,
      });
      const { paid } = await getFeeSummary(owner.client, own);
      return { collected: data![0].collected, paid: paid.amount };
    };
    const residentId = await fees.billedResident(own);
    for (const call of ["record_advance", "record_deposit"] as const) {
      ok(
        await owner.client.rpc(call, {
          p_resident_id: residentId,
          p_amount: 300000,
          p_paid_at: today,
          p_mode: "cash",
        }),
      );
    }
    // A deposit is held for the resident, so it is not collected.
    expect(await read()).toEqual({ collected: 300000, paid: 0 });
    expect((await fees.generate(own, last)).summary?.created).toBe(1);
    expect(await read()).toEqual({ collected: 300000, paid: 300000 });
  });
});

describe("a month not billed yet", () => {
  const unbilled = (user: TestUser, month: string, hostel = hostelId) =>
    getUnbilledResidents(user.client, hostel, month);

  it("counts who the bill would be for, leaves out anyone free, and clears once billed", async () => {
    // Everyone with a bed now but the one who stays free.
    const due = NAMES.length - ["neverStayed", "deposit", "free"].length;
    expect(await unbilled(staff, thisMonth)).toBe(due);
    // Voiding a bill leaves that month to be billed again.
    expect(await unbilled(staff, last)).toBe(1);

    const unpriced = await fees.resident(hostelId);
    await fees.stay(hostelId, unpriced, await fees.bed(hostelId, "double"), thisMonth);
    expect(await unbilled(owner, thisMonth)).toBe(due + 1);

    const { summary } = await fees.generate(hostelId, thisMonth);
    expect(summary!.created + summary!.unpriced.length).toBe(due + 1);
    expect(await unbilled(owner, thisMonth)).toBe(1);
  });

  it("calls nobody paid until this month is billed, unless they stay free or have left", async () => {
    const own = (await createHostel(owner.id)).id;
    await fees.setRate(own, "single", RENT, monthStart(-12));
    const [stays, free, left] = [
      await fees.resident(own),
      await fees.resident(own),
      await fees.resident(own),
    ];
    await fees.stay(own, stays, await fees.bed(own), last);
    await fees.stay(own, free, await fees.bed(own), last);
    await fees.stay(own, left, await fees.bed(own), last, { end: dayOf(last, daysIn(last)) });
    const payFor = async (residentId: string, month: string) => {
      const invoice = (await fees.invoiceFor(residentId, month))!;
      ok(
        await owner.client.rpc("record_payment", {
          p_invoice_id: invoice.id,
          p_amount: invoice.amount,
          p_paid_at: today,
          p_mode: "cash",
        }),
      );
      return invoice.id;
    };
    /** The list's status, and the bed board's mark for whoever has a bed. */
    const read = async () => {
      const [statuses, owed, unbilled] = await Promise.all([
        getResidentFeeStatuses(owner.client, own, [stays, free, left]),
        getOwedByResident(owner.client, own),
        getUnbilledResidentIds(owner.client, own),
      ]);
      const mark = (id: string) =>
        markOf(
          { id, label: "A", status: "occupied", reason: null, occupant: { id, name: "" } },
          owed,
          unbilled,
        );
      return [stays, free, left].map((id) => [statuses.get(id), mark(id)]);
    };

    expect((await fees.generate(own, last)).summary?.created).toBe(3);
    for (const id of [stays, free, left]) await payFor(id, last);
    ok(
      await owner.client.from("discounts").insert({
        hostel_id: own,
        resident_id: free,
        reason: "Cooks for the hostel",
        percent: 100,
        from_month: thisMonth,
      }),
    );
    const waiting = [
      ["none", "unbilled"],
      ["paid", "paid"],
      ["paid", "paid"],
    ];
    expect(await read()).toEqual(waiting);

    expect((await fees.generate(own, thisMonth)).summary?.created).toBe(1);
    expect(await read()).toEqual([["due", "owes"], ...waiting.slice(1)]);

    const bill = (await fees.invoiceFor(stays, thisMonth))!;
    ok(
      await owner.client
        .from("invoices")
        .update({ status: "void", void_reason: "Wrong rent" })
        .eq("id", bill.id),
    );
    expect(await read()).toEqual(waiting);

    await fees.generate(own, thisMonth);
    await payFor(stays, thisMonth);
    expect(await read()).toEqual([["paid", "paid"], ...waiting.slice(1)]);
  });

  it("says nothing about a hostel that is not yours, or to someone signed out", async () => {
    const stranger = await createUser();
    await createHostel(stranger.id);
    expect(await unbilled(stranger, thisMonth)).toBe(0);
    expect((await getUnbilledResidentIds(stranger.client, hostelId)).size).toBe(0);
    const signedOut = await anonClient().rpc("unbilled_residents", {
      p_hostel_id: hostelId,
      p_period_month: thisMonth,
    });
    expect(signedOut.error?.code).toBe("42501");
  });
});
