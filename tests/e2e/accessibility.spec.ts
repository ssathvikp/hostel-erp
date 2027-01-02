import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { shiftMonth } from "@/lib/money";
import { todayIst } from "@/lib/validation";

import { residentRow } from "../support/residents";
import { createUserFactory, TEST_PASSWORD } from "../support/supabase";
import { signIn } from "./helpers";

/**
 * Automated WCAG 2.1 AA checks (axe-core) on every screen, filled with real
 * data so tables, badges and forms are all on the page when it is scanned.
 */
const factory = createUserFactory();
const { admin } = factory;

test.afterAll(factory.cleanup);

async function expectNoViolations(page: Page, path: string, prepare?: () => Promise<void>) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  await prepare?.();
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const summary = violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    help: v.help,
    targets: v.nodes.slice(0, 5).map((n) => n.target.join(" ")),
  }));
  expect.soft(summary, `accessibility violations on ${path}`).toEqual([]);
}

test("signed-out screens", async ({ page }) => {
  for (const path of [
    "/login",
    "/resident",
    `/resident/setup/${"0".repeat(48)}`,
    "/signup",
    "/forgot-password",
    "/legal/terms",
    "/legal/privacy",
    "/legal/refunds",
    "/legal/contact",
    "/legal/residents",
    `/invite/${"0".repeat(48)}`,
  ]) {
    await expectNoViolations(page, path);
  }
});

test("a new owner's onboarding screen", async ({ page }) => {
  const owner = await factory.createUser({ fullName: "Neha Iyer" });
  await signIn(page, owner.email, TEST_PASSWORD);
  await expectNoViolations(page, "/onboarding");
});

test("every signed-in screen with data on it", async ({ page }) => {
  test.setTimeout(240_000);
  const owner = await factory.createUser({ fullName: "Kiran Das" });
  const hostel = await factory.createHostel(owner.id, { name: "Access PG" });
  const { data: room } = await admin
    .from("rooms")
    .insert({
      hostel_id: hostel.id,
      room_number: "21",
      floor: 2,
      sharing_type: "double",
      capacity: 2,
    })
    .select("id")
    .single();
  const { data: beds } = await admin.from("beds").select("id").eq("room_id", room!.id);
  const { data: resident } = await admin
    .from("residents")
    .insert(residentRow(hostel.id, { full_name: "Meera Pillai" }))
    .select("id")
    .single();
  await admin.from("allocations").insert({
    hostel_id: hostel.id,
    resident_id: resident!.id,
    bed_id: beds![0].id,
    room_id: room!.id,
    start_date: shiftMonth(todayIst(), -2),
    created_by: owner.id,
  });
  await owner.client.rpc("set_fee_structure", {
    p_hostel_id: hostel.id,
    p_sharing_type: "double",
    p_monthly_amount: 750000,
    p_effective_from: shiftMonth(todayIst(), -6),
  });
  await owner.client.rpc("generate_invoices", {
    p_hostel_id: hostel.id,
    p_period_month: shiftMonth(todayIst(), -1),
  });
  const { data: invoice } = await admin
    .from("invoices")
    .select("id")
    .eq("resident_id", resident!.id)
    .single();
  const { data: payment } = await owner.client
    .from("payments")
    .insert({
      hostel_id: hostel.id,
      invoice_id: invoice!.id,
      amount: 250000,
      paid_at: todayIst(),
      mode: "cash",
    })
    .select("id")
    .single();
  // A pending cheque and a meter reading, so both lists have rows.
  await owner.client.rpc("record_cheque", {
    p_invoice_id: invoice!.id,
    p_amount: 100000,
    p_paid_at: todayIst(),
    p_cheque_number: "000123",
    p_bank: "Indian Bank",
  });
  await owner.client.from("electricity_rates").insert({ hostel_id: hostel.id, unit_rate: 800 });
  await owner.client.rpc("record_meter_reading", {
    p_room_id: room!.id,
    p_period_month: shiftMonth(todayIst(), -1),
    p_opening: 10,
    p_closing: 40,
  });

  // A worker and a complaint with history, so the complaint screens have rows.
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
    .insert({ worker_id: worker!.id, hostel_id: hostel.id, preferred_trades: ["plumber"] });
  const { data: plumbing } = await admin
    .from("complaint_categories")
    .select("id")
    .eq("hostel_id", hostel.id)
    .eq("name", "Plumbing")
    .single();
  const { data: complaint } = await owner.client.rpc("raise_complaint", {
    p_hostel_id: hostel.id,
    p_category_id: plumbing!.id,
    p_title: "Tap leaking",
    p_room_id: room!.id,
    p_resident_id: resident!.id,
  });
  await owner.client.from("maintenance_schedules").insert({
    hostel_id: hostel.id,
    title: "Clean the water tank",
    category_id: plumbing!.id,
    area: "Terrace",
    every: 3,
    unit: "month",
    next_due: todayIst(),
  });
  const { data: jobToken } = await owner.client.rpc("create_job_link", {
    p_complaint_id: complaint!,
  });

  // The newer screens: a second hostel, staff, spending, visitors, food and messages.
  await factory.createHostel(owner.id, { name: "Second PG" });
  await admin.from("hostels").update({ gstin: "29ABCDE1234F1Z5" }).eq("id", hostel.id);
  await factory.createUser({
    fullName: "Sita Warden",
    profile: { role: "staff", hostel_id: hostel.id },
  });
  await owner.client.rpc("invite_staff", {
    p_hostel_id: hostel.id,
    p_email: "waiting@example.com",
    p_full_name: "Waiting Warden",
  });
  await owner.client
    .from("staff_records")
    .insert({ hostel_id: hostel.id, full_name: "Cook", job: "cook", monthly_salary: 1500000 });
  await owner.client.from("expenses").insert({
    hostel_id: hostel.id,
    category: "groceries",
    amount: 50000,
    spent_on: todayIst(),
    mode: "cash",
  });
  await owner.client.from("enquiries").insert({
    hostel_id: hostel.id,
    full_name: "Asking",
    phone: "9876543211",
    follow_up_on: todayIst(),
  });
  await owner.client.from("visitors").insert({
    hostel_id: hostel.id,
    full_name: "Uncle",
    phone: "9876543210",
    purpose: "family",
    resident_id: resident!.id,
  });
  await owner.client.rpc("save_meal_menu", {
    p_hostel_id: hostel.id,
    p_items: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, meal: "lunch", items: "Rice" })),
  });
  await admin.from("sms_outbox").insert({
    hostel_id: hostel.id,
    to_phone: "9876543210",
    kind: "fee_due",
    variables: ["Rs 1", "Access PG", "today"],
    preview: "Rs 1 due",
    attempts: 5,
    last_error: "Refused",
  });

  await signIn(page, owner.email, TEST_PASSWORD);
  for (const path of [
    "/dashboard",
    "/occupancy",
    "/rooms",
    "/rooms/new",
    "/rooms/bulk",
    `/rooms/${room!.id}`,
    `/rooms/${room!.id}/edit`,
    "/residents",
    "/residents/new",
    `/residents/${resident!.id}`,
    `/residents/${resident!.id}/edit`,
    "/fees",
    "/fees/charges",
    "/fees/cheques",
    "/fees/electricity",
    "/reports",
    `/fees/${invoice!.id}`,
    `/fees/${invoice!.id}/print`,
    `/fees/${invoice!.id}/print?payment=${payment!.id}`,
    "/settings",
    "/settings/hostel",
    "/settings/fees",
    "/settings/workers",
    "/settings/complaints",
    "/complaints?show=progress",
    "/complaints/new",
    `/complaints/${complaint}`,
    "/complaints/maintenance",
    "/notices",
    "/inbox",
    "/reports/complaints",
    "/reports/branches",
    "/expenses",
    "/enquiries",
    "/visitors",
    "/visitors?show=all",
    "/mess",
    `/mess?day=${todayIst()}&meal=lunch`,
    "/attendance",
    "/settings/messages",
    "/settings/staff",
    "/settings/import",
    `/job/${jobToken}`,
    `/job/${"0".repeat(48)}`,
  ]) {
    await expectNoViolations(page, path);
  }

  // The occupancy trend's table view, opened.
  await expectNoViolations(page, "/dashboard?range=last_month", () =>
    page.getByText("Show as table").click(),
  );
});
