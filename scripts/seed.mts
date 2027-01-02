/**
 * Seeds the local database with a demo hostel (E9-T6): an owner and a staff
 * member, 40 beds over three floors, 25 residents, live allocations, rates,
 * three months of invoices and a realistic mix of payments, plus a mess
 * charge, metered electricity, deposits, late fees and a pending cheque,
 * and the hostel's workers, a few complaints and preventive maintenance,
 * a weekly menu, staff records, expenses and a visitor, rent by UPI with two
 * payments to confirm, a message to residents and a month of staff attendance.
 *
 * Idempotent: every step looks for what it would create first, so running
 * it again adds nothing. Test suites never depend on it.
 *
 * Usage: npm run db:seed   (after `npm run db:start` and `npm run env:local`)
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !serviceKey || !anonKey) {
  console.error("Supabase keys are missing. Run `npm run db:start`, then `npm run env:local`.");
  process.exit(1);
}
// Demo data must never reach a hosted project.
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url)) {
  console.error(`Refusing to seed ${url}: the seed script only runs against local Supabase.`);
  process.exit(1);
}

const PASSWORD = "Demo-passw0rd";
const OWNER = { email: "owner@demo.hostel-erp.test", fullName: "Lakshmi Narayanan" };
const STAFF = { email: "warden@demo.hostel-erp.test", fullName: "Suresh Kumar" };
// A platform admin (EP-10). They set up MFA at /admin/mfa on first sign-in.
const ADMIN = { email: "admin@demo.hostel-erp.test", fullName: "Platform Admin" };
const HOSTEL_NAME = "Sunrise Residency";

const options = { auth: { autoRefreshToken: false, persistSession: false } } as const;
const admin = createClient(url, serviceKey, options);

/**
 * Stops the seed on the first error. Writes without `.select()` return no
 * data; only reads use the return value, and those always return rows.
 */
function check<R extends { data: unknown; error: unknown }>(
  result: R,
  what: string,
): NonNullable<R["data"]> {
  if (result.error) {
    console.error(`Seeding failed while ${what}:`, result.error);
    process.exit(1);
  }
  return result.data as NonNullable<R["data"]>;
}

// ---------------------------------------------------------------------------
// Dates, in India's calendar like the app
// ---------------------------------------------------------------------------

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

function monthStart(offset: number): string {
  const [year, month] = today.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 10);
}

function addDays(date: string, days: number): string {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Users and hostel
// ---------------------------------------------------------------------------

async function ensureUser(email: string, fullName: string): Promise<string> {
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const existing = data?.users.find((user) => user.email === email);
  if (existing) return existing.id;
  const created = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  return check(created, `creating ${email}`).user!.id;
}

async function ensureHostel(ownerId: string): Promise<string> {
  const found = check(
    await admin.from("hostels").select("id").eq("owner_id", ownerId).eq("name", HOSTEL_NAME),
    "looking up the hostel",
  );
  if (found.length > 0) return found[0].id;
  const created = await admin
    .from("hostels")
    .insert({
      owner_id: ownerId,
      name: HOSTEL_NAME,
      type: "co_ed",
      phone: "9845012345",
      email: "hello@sunrise.example",
      address: "14, 5th Cross, Koramangala 4th Block",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560034",
      floors: 3,
      status: "active",
    })
    .select("id")
    .single();
  return check(created, "creating the hostel").id;
}

// ---------------------------------------------------------------------------
// Inventory: 40 beds over three floors
// ---------------------------------------------------------------------------

const ROOMS = [
  ...["101", "102", "103", "104", "105"].map((n) => [n, 1, "double", 2] as const),
  ...["201", "202", "203", "204", "205"].map((n) => [n, 2, "triple", 3] as const),
  ...["301", "302", "303"].map((n) => [n, 3, "four_plus", 4] as const),
  ...["304", "305", "306"].map((n) => [n, 3, "single", 1] as const),
];

const RATES = { single: 1200000, double: 850000, triple: 700000, four_plus: 600000 } as const;

async function ensureInventory(hostelId: string) {
  check(
    await admin.from("rooms").upsert(
      ROOMS.map(([room_number, floor, sharing_type, capacity]) => ({
        hostel_id: hostelId,
        room_number,
        floor,
        sharing_type,
        capacity,
      })),
      { onConflict: "hostel_id,room_number", ignoreDuplicates: true },
    ),
    "creating rooms",
  );

  // One bed under maintenance, so the occupancy view shows every state.
  check(
    await admin
      .from("beds")
      .update({ status: "maintenance", status_reason: "Mattress replacement" })
      .eq("hostel_id", hostelId)
      .eq("bed_label", "205-C")
      .eq("status", "available"),
    "marking a bed for maintenance",
  );

  for (const [sharingType, amount] of Object.entries(RATES)) {
    const existing = check(
      await admin
        .from("fee_structures")
        .select("id")
        .eq("hostel_id", hostelId)
        .eq("sharing_type", sharingType),
      "looking up rates",
    );
    if (existing.length === 0) {
      check(
        await admin.from("fee_structures").insert({
          hostel_id: hostelId,
          sharing_type: sharingType,
          monthly_amount: amount,
          effective_from: monthStart(-6),
        }),
        "setting rates",
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Residents and their stays
// ---------------------------------------------------------------------------

const NAMES = [
  ["Aarav Sharma", "male"],
  ["Diya Patel", "female"],
  ["Vihaan Reddy", "male"],
  ["Ananya Iyer", "female"],
  ["Arjun Nair", "male"],
  ["Ishita Gupta", "female"],
  ["Kabir Singh", "male"],
  ["Meera Krishnan", "female"],
  ["Rohan Das", "male"],
  ["Saanvi Joshi", "female"],
  ["Aditya Rao", "male"],
  ["Kavya Menon", "female"],
  ["Rahul Verma", "male"],
  ["Pooja Hegde", "female"],
  ["Nikhil Kulkarni", "male"],
  ["Sneha Pillai", "female"],
  ["Karthik Subramanian", "male"],
  ["Riya Banerjee", "female"],
  ["Siddharth Mehta", "male"],
  ["Tanvi Deshpande", "female"],
  ["Varun Choudhary", "male"],
  ["Neha Agarwal", "female"],
  ["Manish Tiwari", "male"],
  ["Priyanka Bose", "female"],
  ["Harsh Malhotra", "male"],
  ["Lakshya Shetty", "male"],
  ["Aishwarya Nambiar", "female"],
  ["Devansh Kapoor", "male"],
  ["Shruti Mishra", "female"],
  ["Yash Gowda", "male"],
  ["Keerthana Raj", "female"],
  ["Omkar Patil", "male"],
  ["Zoya Khan", "female"],
  ["Gautham Bhat", "male"],
  ["Nandini Chawla", "female"],
  ["Faizan Ahmed", "male"],
  ["Lavanya Murthy", "female"],
  ["Tejas Jain", "male"],
] as const;

/** Residents who have stayed but left, or registered but not yet given a bed. */
const NOT_LIVING_HERE = new Set([22, 23, 24]);

async function ensureResidents(hostelId: string, ownerId: string) {
  check(
    await admin.from("residents").upsert(
      NAMES.map(([full_name, gender], i) => ({
        hostel_id: hostelId,
        full_name,
        gender,
        phone: `98860${String(10001 + i).padStart(5, "0")}`,
        email: `${full_name.split(" ")[0].toLowerCase()}@example.com`,
        dob: `200${i % 6}-0${(i % 9) + 1}-1${i % 9}`,
        id_proof_type: "aadhaar",
        id_proof_last4: String(4000 + i),
        id_proof_hash: createHash("sha256").update(`seed-aadhaar-${i}`).digest("hex"),
        guardian_name: `Parent of ${full_name.split(" ")[0]}`,
        guardian_phone: `97400${String(20001 + i).padStart(5, "0")}`,
        permanent_address: "Demo address, Andhra Pradesh",
        joining_date: monthStart(-4),
        created_by: ownerId,
      })),
      { onConflict: "hostel_id,phone", ignoreDuplicates: true },
    ),
    "creating residents",
  );

  const residents = check(
    await admin
      .from("residents")
      .select("id, phone, allocations(id)")
      .eq("hostel_id", hostelId)
      .order("phone"),
    "reading residents",
  );
  const beds = check(
    await admin
      .from("bed_states")
      .select("id, room_id, bed_label, status")
      .eq("hostel_id", hostelId)
      .eq("status", "available")
      .order("bed_label"),
    "reading vacant beds",
  );

  let bedIndex = 0;
  for (const [i, resident] of residents.entries()) {
    if (resident.allocations.length > 0 || NOT_LIVING_HERE.has(i)) continue;
    const bed = beds[bedIndex++];
    if (!bed) break;
    // Arrivals spread over the last four months, some mid-month.
    const start = addDays(monthStart(-3 + (i % 4)), (i * 3) % 20);
    check(
      await admin.from("allocations").insert({
        hostel_id: hostelId,
        resident_id: resident.id,
        bed_id: bed.id!,
        room_id: bed.room_id!,
        start_date: start > today ? today : start,
        // Two residents pay a negotiated rent.
        rent_override: i === 3 || i === 11 ? 750000 : null,
        created_by: ownerId,
      }),
      "allocating beds",
    );
  }
}

// ---------------------------------------------------------------------------
// Invoices and payments
// ---------------------------------------------------------------------------

async function ensureBilling(hostelId: string, owner: SupabaseClient) {
  for (const offset of [-2, -1, 0]) {
    check(
      await owner.rpc("generate_invoices", {
        p_hostel_id: hostelId,
        p_period_month: monthStart(offset),
        p_due_day: 5,
      }),
      `generating invoices for ${monthStart(offset)}`,
    );
  }

  const invoices = check(
    await admin
      .from("invoice_balances")
      .select("id, period_month, balance, paid, pending_cheques")
      .eq("hostel_id", hostelId)
      .eq("status", "issued")
      .order("period_month")
      .order("resident_name"),
    "reading invoices",
  );

  const modes = ["upi", "cash", "bank_transfer", "upi", "card"] as const;
  for (const [i, invoice] of invoices.entries()) {
    // Credit from before may have settled it already.
    const amount = (invoice.balance ?? 0) - (invoice.pending_cheques ?? 0);
    if ((invoice.paid ?? 0) > 0 || amount <= 0) continue;
    const month = invoice.period_month!;
    // Two months ago: nearly everyone paid. Last month: a mix. This month:
    // the early payers only.
    const share =
      month === monthStart(-2)
        ? i % 9 === 0
          ? 0
          : 1
        : month === monthStart(-1)
          ? [1, 1, 0.5, 0, 1, 0.4][i % 6]
          : [1, 0, 0, 0.5][i % 4];
    if (share === 0) continue;
    const paidAt = addDays(month, 2 + (i % 6));
    check(
      await owner.from("payments").insert({
        hostel_id: hostelId,
        invoice_id: invoice.id!,
        amount: share === 1 ? amount : Math.round((amount * share) / 100) * 100,
        paid_at: paidAt > today ? today : paidAt,
        mode: modes[i % modes.length],
        reference: i % 2 === 0 ? `UTR${String(410000000 + i * 7919)}` : null,
      }),
      "recording payments",
    );
  }
}

// ---------------------------------------------------------------------------
// Fees beyond rent (EP-13): mess, electricity, late fees, deposits, a cheque
// ---------------------------------------------------------------------------

/** A monthly mess charge and metered electricity, before anything is billed. */
async function ensureFeeSetup(hostelId: string, owner: SupabaseClient) {
  const existing = check(
    await admin.from("fee_heads").select("id").eq("hostel_id", hostelId).eq("name", "Mess"),
    "reading fee heads",
  );
  if (existing.length === 0) {
    const [head] = check(
      await owner
        .from("fee_heads")
        .insert({ hostel_id: hostelId, name: "Mess", billing: "monthly", pricing: "flat" })
        .select("id"),
      "adding the mess charge",
    );
    check(
      await owner.rpc("set_fee_head_rate", {
        p_fee_head_id: head.id,
        p_amount: 250000,
        p_effective_from: monthStart(-12),
      }),
      "pricing the mess charge",
    );
  }

  const rate = check(
    await admin.from("electricity_rates").select("hostel_id").eq("hostel_id", hostelId),
    "reading the electricity rate",
  );
  if (rate.length === 0) {
    check(
      await owner.from("electricity_rates").insert({ hostel_id: hostelId, unit_rate: 900 }),
      "setting the electricity rate",
    );
  }

  const rule = check(
    await admin.from("late_fee_rules").select("hostel_id").eq("hostel_id", hostelId),
    "reading the late fee rule",
  );
  if (rule.length === 0) {
    check(
      await owner.from("late_fee_rules").insert({
        hostel_id: hostelId,
        grace_days: 5,
        kind: "fixed",
        amount: 20000,
      }),
      "setting the late fee rule",
    );
  }
}

/**
 * Meter readings for the three months before this one, for every room that
 * had someone in it. Each month's units follow on from the last.
 */
async function ensureMeterReadings(hostelId: string, owner: SupabaseClient) {
  const rooms = check(
    await admin
      .from("rooms")
      .select("id, room_number")
      .eq("hostel_id", hostelId)
      .order("room_number"),
    "reading rooms",
  );
  for (const [i, room] of rooms.entries()) {
    let closing = 1000 + i * 250;
    for (const offset of [-3, -2, -1]) {
      const month = monthStart(offset);
      const [read] = check(
        await admin
          .from("meter_readings")
          .select("closing")
          .eq("room_id", room.id)
          .eq("period_month", month)
          .is("voided_at", null),
        "reading meter readings",
      );
      if (read) {
        closing = Number(read.closing);
        continue;
      }
      const missing = check(
        await owner.rpc("missing_meter_readings", { p_hostel_id: hostelId, p_period_month: month }),
        "finding rooms to read",
      );
      if (!missing.some((row: { room_id: string }) => row.room_id === room.id)) continue;
      const opening = closing;
      closing = opening + 40 + ((i * 37 + offset * 11) % 90);
      check(
        await owner.rpc("record_meter_reading", {
          p_room_id: room.id,
          p_period_month: month,
          p_opening: opening,
          p_closing: closing,
        }),
        `reading room ${room.room_number}`,
      );
    }
  }
}

/** Deposits for most residents, a pending cheque, and today's late fees. */
async function ensureMoneyExtras(hostelId: string, owner: SupabaseClient) {
  const residents = check(
    await admin
      .from("residents")
      .select("id")
      .eq("hostel_id", hostelId)
      .eq("status", "active")
      .order("full_name"),
    "reading residents",
  );
  for (const [i, resident] of residents.entries()) {
    if (i % 5 === 4) continue;
    const held = check(
      await admin.from("deposit_ledger").select("id").eq("resident_id", resident.id).limit(1),
      "reading deposits",
    );
    if (held.length > 0) continue;
    check(
      await owner.rpc("record_deposit", {
        p_resident_id: resident.id,
        p_amount: 1000000,
        p_paid_at: monthStart(-2),
        p_mode: i % 2 === 0 ? "bank_transfer" : "upi",
      }),
      "recording a deposit",
    );
  }

  const pending = check(
    await admin.from("pending_cheques").select("id").eq("hostel_id", hostelId),
    "reading pending cheques",
  );
  if (pending.length === 0) {
    const [open] = check(
      await admin
        .from("invoice_balances")
        .select("id, balance, pending_cheques")
        .eq("hostel_id", hostelId)
        .eq("period_month", monthStart(0))
        .eq("status", "issued")
        .gt("balance", 0)
        .order("resident_name")
        .limit(1),
      "finding an invoice for a cheque",
    );
    if (open) {
      check(
        await owner.rpc("record_cheque", {
          p_invoice_id: open.id!,
          p_amount: open.balance! - open.pending_cheques!,
          p_paid_at: today,
          p_cheque_number: "004127",
          p_bank: "Canara Bank",
        }),
        "recording a cheque",
      );
    }
  }

  check(await owner.rpc("apply_late_fees", { p_hostel_id: hostelId }), "applying late fees");
}

// ---------------------------------------------------------------------------
// Complaints and maintenance (EP-15)
// ---------------------------------------------------------------------------

const WORKERS = [
  {
    kind: "on_site",
    name: "Ramesh Caretaker",
    phone: "9845000001",
    trades: ["general", "cleaner"],
  },
  {
    kind: "vendor",
    name: "Manjunath",
    business_name: "Sri Ganesh Electricals",
    phone: "9845000002",
    trades: ["electrician"],
    call_out_charge: 30000,
    preferred: ["electrician"],
  },
  {
    kind: "vendor",
    name: "Imran",
    business_name: "Imran Plumbing Works",
    phone: "9845000003",
    trades: ["plumber"],
    call_out_charge: 25000,
    preferred: ["plumber"],
  },
  { kind: "vendor", name: "Joseph", phone: "9845000004", trades: ["carpenter", "general"] },
] as const;

/** Workers, a handful of complaints in different states, and two recurring tasks. */
async function ensureComplaints(hostelId: string, ownerId: string, owner: SupabaseClient) {
  for (const worker of WORKERS) {
    const found = check(
      await admin.from("workers").select("id").eq("owner_id", ownerId).eq("phone", worker.phone),
      "looking up workers",
    );
    let id = found[0]?.id as string | undefined;
    if (!id) {
      const { preferred, ...row } = { preferred: [] as readonly string[], ...worker };
      void preferred;
      id = check(
        await admin
          .from("workers")
          .insert({ ...row, trades: [...row.trades], owner_id: ownerId })
          .select("id")
          .single(),
        "adding a worker",
      ).id as string;
    }
    check(
      await admin.from("worker_hostels").upsert(
        {
          worker_id: id,
          hostel_id: hostelId,
          preferred_trades: "preferred" in worker ? [...worker.preferred] : [],
        },
        { onConflict: "worker_id,hostel_id", ignoreDuplicates: true },
      ),
      "linking a worker to the hostel",
    );
  }

  const existing = check(
    await admin.from("complaints").select("id").eq("hostel_id", hostelId).limit(1),
    "reading complaints",
  );
  if (existing.length === 0) {
    const categories = check(
      await admin.from("complaint_categories").select("id, name").eq("hostel_id", hostelId),
      "reading complaint categories",
    );
    const category = (name: string) => categories.find((c) => c.name === name)!.id as string;
    const rooms = check(
      await admin.from("rooms").select("id, room_number").eq("hostel_id", hostelId),
      "reading rooms",
    );
    const room = (number: string) => rooms.find((r) => r.room_number === number)!.id as string;
    const occupants = check(
      await admin
        .from("resident_directory")
        .select("id, room_id")
        .eq("hostel_id", hostelId)
        .not("room_id", "is", null)
        .order("full_name"),
      "reading residents with rooms",
    );
    const residentIn = (roomId: string) => occupants.find((r) => r.room_id === roomId)?.id;

    const raise = async (input: {
      category: string;
      title: string;
      description?: string;
      priority?: string;
      room?: string;
      area?: string;
    }) => {
      const roomId = input.room ? room(input.room) : undefined;
      return check(
        await owner.rpc("raise_complaint", {
          p_hostel_id: hostelId,
          p_category_id: category(input.category),
          p_title: input.title,
          p_description: input.description,
          p_priority: input.priority ?? "normal",
          p_room_id: roomId,
          p_area: input.area,
          p_resident_id: roomId ? residentIn(roomId) : undefined,
        }),
        `raising "${input.title}"`,
      ) as string;
    };

    await raise({
      category: "Electrical",
      title: "Ceiling fan not working",
      description: "Makes a humming sound but does not turn.",
      priority: "high",
      room: "102",
    });
    const tap = await raise({
      category: "Plumbing",
      title: "Bathroom tap leaking",
      room: "201",
    });
    check(
      await owner.rpc("set_complaint_status", { p_complaint_id: tap, p_status: "in_progress" }),
      "starting a complaint",
    );
    const door = await raise({
      category: "Carpentry",
      title: "Cupboard door off its hinge",
      priority: "low",
      room: "303",
    });
    check(
      await owner.rpc("set_complaint_costs", {
        p_complaint_id: door,
        p_labour: 20000,
        p_material: 15000,
        p_vendor_charge: 0,
        p_payer: "hostel",
      }),
      "recording repair costs",
    );
    check(
      await owner.rpc("set_complaint_status", {
        p_complaint_id: door,
        p_status: "resolved",
        p_note: "New hinges fitted.",
      }),
      "resolving a complaint",
    );
    await raise({
      category: "Internet",
      title: "Wi-Fi drops every evening",
      priority: "urgent",
      area: "Second floor corridor",
    });
  }

  const schedules = check(
    await admin.from("maintenance_schedules").select("id").eq("hostel_id", hostelId).limit(1),
    "reading maintenance schedules",
  );
  if (schedules.length === 0) {
    const categories = check(
      await admin.from("complaint_categories").select("id, name").eq("hostel_id", hostelId),
      "reading complaint categories",
    );
    const category = (name: string) => categories.find((c) => c.name === name)!.id as string;
    check(
      await owner.from("maintenance_schedules").insert([
        {
          hostel_id: hostelId,
          title: "Clean the overhead water tank",
          category_id: category("Plumbing"),
          area: "Terrace",
          every: 3,
          unit: "month",
          next_due: addDays(today, 20),
        },
        {
          hostel_id: hostelId,
          title: "Pest control spray",
          category_id: category("Pest control"),
          area: "Whole building",
          every: 1,
          unit: "month",
          next_due: addDays(today, 6),
        },
      ]),
      "adding maintenance schedules",
    );
  }
}

/** EP-12: a menu, the payroll, a month's spending and a visitor. */
async function ensureOperations(hostelId: string, owner: SupabaseClient) {
  const records = check(
    await admin.from("staff_records").select("id").eq("hostel_id", hostelId).limit(1),
    "reading staff records",
  );
  if (records.length > 0) return;

  const meals = { breakfast: "Idli, sambar", lunch: "Rice, dal, curry", dinner: "Chapati, sabzi" };
  check(
    await owner.rpc("save_meal_menu", {
      p_hostel_id: hostelId,
      p_items: [1, 2, 3, 4, 5, 6, 7].flatMap((weekday) =>
        Object.entries(meals).map(([meal, items]) => ({ weekday, meal, items })),
      ),
    }),
    "saving the menu",
  );
  const [cook] = check(
    await owner
      .from("staff_records")
      .insert([
        { hostel_id: hostelId, full_name: "Mallika", job: "cook", monthly_salary: 1800000 },
        { hostel_id: hostelId, full_name: STAFF.fullName, job: "warden", monthly_salary: 2200000 },
      ])
      .select("id"),
    "adding staff records",
  );
  const spent = { hostel_id: hostelId, spent_on: today };
  check(
    await owner
      .from("expenses")
      .insert([
        { ...spent, category: "salary", amount: 1800000, mode: "upi", staff_record_id: cook.id },
      ]),
    "recording a salary",
  );
  check(
    await owner.from("expenses").insert([
      { ...spent, category: "groceries", amount: 1245000, mode: "cash", paid_to: "Local market" },
      { ...spent, category: "electricity", amount: 860000, mode: "bank_transfer" },
    ]),
    "recording expenses",
  );
  check(
    await owner.from("visitors").insert({
      hostel_id: hostelId,
      full_name: "Ramesh Babu",
      phone: "9848012345",
      purpose: "enquiry",
    }),
    "signing in a visitor",
  );
}

// ---------------------------------------------------------------------------
// Rent by UPI, a message to residents, staff attendance
// ---------------------------------------------------------------------------

/** What three months leave behind: spending, notices, visitors, roll calls and more repairs. */
async function ensureMonthsOfRunning(hostelId: string, owner: SupabaseClient) {
  const notices = check(
    await admin.from("hostel_notices").select("id").eq("hostel_id", hostelId).limit(1),
    "reading notices",
  );
  if (notices.length > 0) return;

  const staff = check(
    await admin.from("staff_records").select("id, monthly_salary").eq("hostel_id", hostelId),
    "reading staff records",
  );
  const spentBefore = check(
    await admin
      .from("expenses")
      .select("id")
      .eq("hostel_id", hostelId)
      .lt("spent_on", monthStart(-1))
      .limit(1),
    "reading past expenses",
  );
  for (const [i, offset] of (spentBefore.length > 0 ? [] : [-3, -2, -1]).entries()) {
    const on = (day: number) => ({
      hostel_id: hostelId,
      spent_on: addDays(monthStart(offset), day),
    });
    check(
      await owner.from("expenses").insert([
        {
          ...on(1),
          category: "groceries",
          amount: 1420000 + i * 90000,
          mode: "cash",
          paid_to: "Local market",
        },
        {
          ...on(14),
          category: "groceries",
          amount: 1180000 + i * 70000,
          mode: "upi",
          paid_to: "Local market",
        },
        { ...on(8), category: "electricity", amount: 910000 - i * 40000, mode: "bank_transfer" },
        { ...on(9), category: "internet", amount: 249900, mode: "upi" },
        { ...on(11), category: "gas", amount: 540000, mode: "cash", paid_to: "Gas agency" },
        { ...on(17), category: "cleaning", amount: 185000 + i * 15000, mode: "cash" },
        { ...on(22), category: "water", amount: 320000, mode: "cash", paid_to: "Water tanker" },
      ]),
      "recording past expenses",
    );
    check(
      await owner.from("expenses").insert(
        staff.map(({ id, monthly_salary }) => ({
          ...on(27),
          category: "salary",
          amount: monthly_salary,
          mode: "upi",
          staff_record_id: id,
        })),
      ),
      "recording past salaries",
    );
  }

  check(
    await owner.from("hostel_notices").insert([
      {
        hostel_id: hostelId,
        kind: "rules",
        title: "House rules",
        body: "Gate closes at 10:30 pm.\nVisitors stay in the lobby.\nPlease keep the corridors quiet after 11 pm.",
        pinned: true,
      },
      {
        hostel_id: hostelId,
        kind: "notice",
        title: "No water on Sunday morning",
        body: "The tank is being cleaned from 9 am to 12 noon. Please store water the night before.",
        pinned: false,
        show_until: addDays(today, 5),
      },
      {
        hostel_id: hostelId,
        kind: "event",
        title: "Pongal lunch on the terrace",
        body: "Everyone is invited. Tell the warden if you are bringing a guest.",
        pinned: false,
        show_until: addDays(today, 20),
      },
    ]),
    "posting notices",
  );

  const living = check(
    await admin
      .from("resident_directory")
      .select("id, full_name")
      .eq("hostel_id", hostelId)
      .not("room_id", "is", null)
      .order("full_name"),
    "reading residents with beds",
  );
  for (let ago = 7; ago >= 1; ago -= 1) {
    check(
      await owner.rpc("mark_night", {
        p_hostel_id: hostelId,
        p_night: addDays(today, -ago),
        p_marks: Object.fromEntries(
          living.map(({ id }, i) => {
            const n = ago * 5 + i;
            return [id, n % 17 === 0 ? "absent" : n % 9 === 0 ? "leave" : "present"];
          }),
        ),
      }),
      "marking a night",
    );
  }

  const visits = [
    ["Suresh Sharma", "family", 0, null],
    ["Courier delivery", "delivery", 1, "Parcel left at the desk"],
    ["Anil Mehta", "friend", 1, null],
    ["Geetha Iyer", "family", 3, "Brought food from home"],
    ["Lift mechanic", "work", 4, "Yearly service"],
    ["Farida Khan", "family", 6, null],
  ] as const;
  for (const [i, [full_name, purpose, ago, note]] of visits.entries()) {
    const came = Date.now() - (ago * 24 + 1) * 3_600_000;
    check(
      await admin.from("visitors").insert({
        hostel_id: hostelId,
        full_name,
        phone: `98480${String(22001 + i)}`,
        purpose,
        note,
        resident_id: purpose === "family" || purpose === "friend" ? living[i * 3]?.id : null,
        came_at: new Date(came).toISOString(),
        // The one who came today is still inside.
        left_at: ago === 0 ? null : new Date(came + 50 * 60_000).toISOString(),
      }),
      "signing in visitors",
    );
  }

  const categories = check(
    await admin.from("complaint_categories").select("id, name").eq("hostel_id", hostelId),
    "reading complaint categories",
  );
  const rooms = check(
    await admin.from("rooms").select("id, room_number").eq("hostel_id", hostelId),
    "reading rooms",
  );
  const repairs = [
    ["Plumbing", "Shower drain blocked", "301", "high", null],
    ["Electrical", "Tube light flickers", "104", "normal", "resolved"],
    ["Carpentry", "Bed frame creaks", "302", "low", null],
    ["Internet", "No Wi-Fi signal in the room", "303", "normal", "in_progress"],
  ] as const;
  for (const [category, title, number, priority, status] of repairs) {
    const id = check(
      await owner.rpc("raise_complaint", {
        p_hostel_id: hostelId,
        p_category_id: categories.find((c) => c.name === category)!.id,
        p_title: title,
        p_priority: priority,
        p_room_id: rooms.find((room) => room.room_number === number)!.id,
      }),
      `raising "${title}"`,
    ) as string;
    if (!status) continue;
    check(
      await owner.rpc("set_complaint_status", {
        p_complaint_id: id,
        p_status: status,
        p_note: status === "resolved" ? "Starter replaced." : undefined,
      }),
      "moving a complaint on",
    );
  }
}

/** Three people asking about a bed: one to call today, one late, one later. */
async function ensureEnquiries(hostelId: string, owner: SupabaseClient) {
  const known = check(
    await admin.from("enquiries").select("id").eq("hostel_id", hostelId).limit(1),
    "reading enquiries",
  );
  if (known.length > 0) return;
  const rows = [
    ["Ramesh Babu", "9848012345", "double", 0, 12, "For his son. Told him Rs 7,500 with food."],
    ["Sneha Kulkarni", "9848012346", "single", -2, 5, null],
    ["Imran Sheikh", "9848012347", null, 6, null, "Exams until next week, then decides."],
  ] as const;
  for (const [full_name, phone, sharing_type, call, move, note] of rows) {
    check(
      await owner.from("enquiries").insert({
        hostel_id: hostelId,
        full_name,
        phone,
        sharing_type,
        note,
        follow_up_on: addDays(today, call),
        move_in_on: move === null ? null : addDays(today, move),
      }),
      "adding an enquiry",
    );
  }
}

/** A made-up UPI ID and two payments waiting to be confirmed. */
async function ensureUpi(hostelId: string, owner: SupabaseClient) {
  const accounts = check(
    await admin.from("upi_accounts").select("hostel_id").eq("hostel_id", hostelId),
    "reading the UPI ID",
  );
  if (accounts.length > 0) return;
  check(
    await owner.rpc("set_upi_account", {
      p_hostel_id: hostelId,
      p_vpa: "sunrise.demo@example",
      p_payee_name: HOSTEL_NAME,
      p_enabled: true,
    }),
    "setting the UPI ID",
  );
  const owing = check(
    await admin
      .from("invoice_balances")
      .select("resident_id, balance, pending_cheques")
      .eq("hostel_id", hostelId)
      .eq("status", "issued")
      .gt("balance", 0)
      .order("resident_name"),
    "finding residents who owe",
  );
  let made = 0;
  const seen = new Set<string>();
  for (const invoice of owing) {
    if (made === 2) break;
    if (seen.has(invoice.resident_id) || invoice.balance <= invoice.pending_cheques) continue;
    seen.add(invoice.resident_id);
    // Residents who have left have no page to pay from.
    const link = await owner.rpc("resident_link", { p_resident_id: invoice.resident_id });
    if (link.error) continue;
    check(
      await admin.rpc("resident_home_claim", {
        p_token: link.data,
        p_amount: invoice.balance - invoice.pending_cheques,
        p_paid_on: today,
        p_reference: String(500000000001 + made),
      }),
      "sending a UPI payment",
    );
    made += 1;
  }
}

async function ensureMessage(hostelId: string, owner: SupabaseClient) {
  const sent = check(
    await admin.from("resident_messages").select("id").eq("hostel_id", hostelId).limit(1),
    "reading messages",
  );
  if (sent.length > 0) return;
  check(
    await owner.rpc("create_resident_message", {
      p_hostel_id: hostelId,
      p_title: "No water tomorrow morning",
      p_body: "Hello {name}, the tank is being cleaned. There is no water from 10 to 12 tomorrow.",
      p_audience: "everyone",
    }),
    "writing a message",
  );
}

/** Two residents write: one to the office, one to only the owner. */
async function ensureConversations(hostelId: string, owner: SupabaseClient) {
  const written = check(
    await admin.from("resident_threads").select("id").eq("hostel_id", hostelId).limit(1),
    "reading conversations",
  );
  if (written.length > 0) return;
  const residents = check(
    await admin
      .from("resident_directory")
      .select("id")
      .eq("hostel_id", hostelId)
      .not("bed_label", "is", null)
      .order("full_name")
      .limit(2),
    "reading residents",
  );
  const [first, second] = await Promise.all(
    residents.map(async ({ id }) =>
      check(await owner.rpc("resident_link", { p_resident_id: id }), "making a page link"),
    ),
  );
  const write = async (token: string, audience: string, session: string, body: string) =>
    check(
      await admin.rpc("resident_home_send", {
        p_token: token,
        p_audience: audience,
        p_session: session,
        p_body: body,
      }),
      "writing to the hostel",
    );
  await write(first, "office", "", "Can I move to a two-sharing room next month?");
  check(
    await owner.rpc("message_resident", {
      p_resident_id: residents[0].id,
      p_audience: "office",
      p_body: "Yes. Room 104 has a bed from the 1st. Shall I keep it for you?",
    }),
    "answering a resident",
  );
  await write(first, "office", "", "Yes please, thank you.");
  const session = check(
    await admin.rpc("resident_home_set_pin", { p_token: second, p_pin: "2580" }),
    "setting a PIN",
  );
  await write(second, "owner", session, "My salary is late. Can I pay half the rent now?");
}

/** The last 30 days, with today left for whoever tries the demo. */
async function ensureStaffAttendance(hostelId: string, owner: SupabaseClient) {
  const marked = check(
    await admin.from("staff_attendance").select("day").eq("hostel_id", hostelId).limit(1),
    "reading staff attendance",
  );
  if (marked.length > 0) return;
  const from = addDays(today, -30);
  // The demo staff were on the payroll before the demo was made.
  check(
    await admin
      .from("staff_records")
      .update({ joined_on: from })
      .eq("hostel_id", hostelId)
      .gt("joined_on", from)
      .is("left_on", null),
    "dating the staff records",
  );
  const staff = check(
    await admin
      .from("staff_records")
      .select("id")
      .eq("hostel_id", hostelId)
      .is("left_on", null)
      .order("full_name"),
    "reading staff records",
  );
  if (staff.length === 0) return;
  for (let ago = 30; ago >= 1; ago -= 1) {
    const marks = staff.map(({ id }, i) => {
      const n = ago + i * 3;
      const status =
        n % 7 === 0 ? "week_off" : n % 11 === 0 ? "absent" : n % 13 === 0 ? "half_day" : "present";
      return [id, { status, note: null }];
    });
    check(
      await owner.rpc("mark_staff_attendance", {
        p_hostel_id: hostelId,
        p_day: addDays(today, -ago),
        p_marks: Object.fromEntries(marks),
      }),
      "marking staff attendance",
    );
  }
}

// ---------------------------------------------------------------------------

const ownerId = await ensureUser(OWNER.email, OWNER.fullName);
const hostelId = await ensureHostel(ownerId);
const staffId = await ensureUser(STAFF.email, STAFF.fullName);
check(
  await admin.from("profiles").update({ role: "staff", hostel_id: hostelId }).eq("id", staffId),
  "making the warden staff",
);

const adminId = await ensureUser(ADMIN.email, ADMIN.fullName);
check(
  await admin.from("profiles").update({ role: "platform_admin" }).eq("id", adminId),
  "making the platform admin",
);

await ensureInventory(hostelId);
await ensureResidents(hostelId, ownerId);

const ownerClient = createClient(url, anonKey, options);
check(
  await ownerClient.auth.signInWithPassword({ email: OWNER.email, password: PASSWORD }),
  "signing in as the owner",
);
await ensureFeeSetup(hostelId, ownerClient);
await ensureMeterReadings(hostelId, ownerClient);
await ensureBilling(hostelId, ownerClient);
await ensureMoneyExtras(hostelId, ownerClient);
await ensureComplaints(hostelId, ownerId, ownerClient);
await ensureOperations(hostelId, ownerClient);
await ensureMonthsOfRunning(hostelId, ownerClient);
await ensureEnquiries(hostelId, ownerClient);
await ensureUpi(hostelId, ownerClient);
await ensureMessage(hostelId, ownerClient);
await ensureConversations(hostelId, ownerClient);
await ensureStaffAttendance(hostelId, ownerClient);

const [{ count: beds }, { count: residents }, { count: invoices }, { count: payments }] =
  await Promise.all(
    (["beds", "residents", "invoices", "payments"] as const).map((table) =>
      admin.from(table).select("id", { count: "exact", head: true }).eq("hostel_id", hostelId),
    ),
  );

console.log(`
Seeded "${HOSTEL_NAME}": ${beds} beds, ${residents} residents, ${invoices} invoices, ${payments} payments.

  Owner   ${OWNER.email}
  Staff   ${STAFF.email}
  Admin   ${ADMIN.email}   (set up an authenticator app at /admin/mfa)
  Password for all three: ${PASSWORD}

Sign in at http://localhost:3000/login
`);
