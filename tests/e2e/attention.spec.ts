import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { daysFromToday, feeFixtures, monthStart } from "../support/fees";
import { createUserFactory, TEST_PASSWORD } from "../support/supabase";
import { inMain, signIn } from "./helpers";

/** "Needs you today": each line appears, matches the list it opens, and goes. */
const factory = createUserFactory();
const { admin } = factory;

test.afterAll(async () => {
  await factory.cleanup();
});

test("the dashboard lists what is waiting, and nothing else", async ({ page }) => {
  test.setTimeout(120_000);
  const owner = await factory.createUser({ fullName: "Attention Owner" });
  const hostel = await factory.createHostel(owner.id, { name: "Morning PG" });
  const warden = await factory.createUser({
    fullName: "Morning Warden",
    profile: { role: "staff", hostel_id: hostel.id },
  });

  await signIn(page, warden.email, TEST_PASSWORD);
  await page.goto("/dashboard");
  const section = inMain(page).getByRole("region", { name: "Needs you today" });
  await expect(section.getByText("Nothing is waiting.")).toBeVisible();

  // One of everything, from a resident's own page and the staff list.
  const fees = feeFixtures(admin, () => owner);
  await fees.setRate(hostel.id, "single", 800000, monthStart(-3));
  const residentId = await fees.resident(hostel.id, { full_name: "Meera Iyer" });
  await fees.stay(hostel.id, residentId, await fees.bed(hostel.id), monthStart(-1));
  await fees.generate(hostel.id, monthStart(-1));
  await owner.client.rpc("set_upi_account", {
    p_hostel_id: hostel.id,
    p_vpa: "morning@okaxis",
    p_payee_name: "MORNING PG",
    p_enabled: true,
  });
  const { data: token } = await owner.client.rpc("resident_link", { p_resident_id: residentId });
  const { data: category } = await admin
    .from("complaint_categories")
    .select("id")
    .eq("hostel_id", hostel.id)
    .eq("name", "Plumbing")
    .single();
  for (const problem of ["Tap leaks", "Drain is blocked", "No hot water", "Flush is broken"]) {
    const { error } = await admin.rpc("resident_home_complain", {
      p_token: token!,
      p_category_id: category!.id,
      p_description: problem,
    });
    expect(error).toBeNull();
  }
  await admin.rpc("resident_home_send", {
    p_token: token!,
    p_audience: "office",
    p_session: "",
    p_body: "Is lunch at one?",
  });
  await admin.rpc("resident_home_claim", {
    p_token: token!,
    p_amount: 800000,
    p_paid_on: daysFromToday(0),
    p_reference: "712345678901",
  });
  await admin.from("staff_records").insert({
    hostel_id: hostel.id,
    full_name: "Raju Cook",
    job: "cook",
    joined_on: daysFromToday(-10),
  });

  await page.reload();
  for (const line of [
    "1 UPI payment to confirm",
    "4 new complaints",
    "1 resident waiting for a reply",
    "Staff attendance not marked today",
  ]) {
    await expect(section.getByRole("link", { name: line })).toBeVisible();
  }
  await expect(section.getByText("Nothing is waiting.")).toHaveCount(0);
  // The newest three are named.
  await expect(section.getByText(/room X\d+/i)).toHaveCount(3);
  // All of it is on the first screen of a small phone.
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(
    section.getByRole("link", { name: "Staff attendance not marked today" }),
  ).toBeInViewport();
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);

  // The number is the length of the list it opens.
  await section.getByRole("link", { name: "4 new complaints" }).click();
  await expect(page).toHaveURL(/status=new/);
  await expect(inMain(page).getByRole("row").filter({ hasText: "Plumbing" })).toHaveCount(4);

  // Each line goes once it is dealt with.
  await page.goto("/staff-attendance");
  await inMain(page).getByRole("button", { name: "Mark everyone else present" }).click();
  await inMain(page).getByRole("button", { name: "Save attendance" }).click();
  await expect(inMain(page).getByText("Saved for 1 person.")).toBeVisible();
  await admin.from("complaints").update({ status: "closed" }).eq("hostel_id", hostel.id);
  await page.goto("/fees/upi");
  await inMain(page)
    .getByRole("button", { name: /^Received/ })
    .click();
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(inMain(page).getByText("No UPI payments to confirm")).toBeVisible();
  await page.goto("/inbox");
  await inMain(page)
    .getByRole("link", { name: /^(Unread )?Meera Iyer/ })
    .click();
  await inMain(page)
    .getByLabel(/^Reply/)
    .fill("Yes");
  await inMain(page).getByRole("button", { name: "Send reply" }).click();
  await expect(inMain(page).getByText("Sent. It is on their page.")).toBeVisible();
  await page.goto("/dashboard");
  await expect(section.getByText("Nothing is waiting.")).toBeVisible();
});
