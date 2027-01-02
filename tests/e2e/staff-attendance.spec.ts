import { readFile } from "node:fs/promises";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { daysFromToday } from "../support/fees";
import { createUserFactory, TEST_PASSWORD } from "../support/supabase";
import { inMain, signIn } from "./helpers";

/** The warden marks who came to work; only the owner sees the month. */
const factory = createUserFactory();
const { admin } = factory;

test.afterAll(async () => {
  await factory.cleanup();
});

async function expectAccessible(page: Page) {
  await expect(page).toHaveTitle(/./);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect
    .soft(
      violations.map((v) => v.id),
      `accessibility on ${page.url()}`,
    )
    .toEqual([]);
}

test("staff mark the day and the owner downloads the month", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const owner = await factory.createUser({ fullName: "Staff Owner" });
  const hostel = await factory.createHostel(owner.id, { name: "Roster PG" });
  const warden = await factory.createUser({
    fullName: "Suresh Warden",
    profile: { role: "staff", hostel_id: hostel.id },
  });

  const desk = await (
    await browser.newContext({ viewport: page.viewportSize() ?? undefined })
  ).newPage();
  await signIn(desk, warden.email, TEST_PASSWORD);
  await desk.goto("/staff-attendance");
  const sheet = inMain(desk);
  await expect(sheet.getByText("Ask the owner to add the staff list.")).toBeVisible();

  const { error } = await admin.from("staff_records").insert(
    ["Raju Cook", "Lakshmi Cleaner", "Venkat Guard"].map((full_name) => ({
      hostel_id: hostel.id,
      full_name,
      job: "cook",
      monthly_salary: 1500000,
      joined_on: daysFromToday(-40),
    })),
  );
  expect(error).toBeNull();

  await desk.reload();
  await expect(sheet.getByText("Not marked yet.")).toBeVisible();
  await expect(sheet.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(desk.getByText("15,000")).toHaveCount(0);
  await expectAccessible(desk);
  await sheet.getByRole("button", { name: "Save attendance" }).click();
  await expect(sheet.getByText("Mark at least one person first.")).toBeVisible();

  const raju = sheet.getByRole("group", { name: /^Raju Cook/ });
  await raju.getByText("Half day").click();
  await sheet.getByText("Add a note").nth(1).click();
  await sheet.getByLabel("Note for Raju Cook").fill("Left at 2 pm");
  await sheet.getByRole("button", { name: "Mark everyone else present" }).click();
  await sheet.getByRole("button", { name: "Save attendance" }).click();
  await expect(sheet.getByText("Saved for 3 people.")).toBeVisible();
  await expect(sheet.getByText("Present: 2 · Half day: 1")).toBeVisible();
  await desk.reload();
  await expect(raju.getByRole("radio", { name: "Half day" })).toBeChecked();
  await expect(sheet.getByLabel("Note for Raju Cook")).toHaveValue("Left at 2 pm");
  await expect(sheet.getByText(/^Marked by Suresh Warden/).first()).toBeVisible();

  // The month is the owner's.
  await expect(sheet.getByRole("link", { name: "See the month" })).toHaveCount(0);
  await desk.goto("/staff-attendance/month");
  await expect(desk.getByText("Attendance by day")).toHaveCount(0);
  await expect(desk.getByRole("link", { name: "Download (CSV)" })).toHaveCount(0);
  expect((await desk.request.get("/staff-attendance/export?month=2026-01")).status()).toBe(404);
  await desk.goto(`/staff-attendance?day=${daysFromToday(-3)}`);
  await expect(sheet.getByRole("button", { name: "Save attendance" })).toHaveCount(0);
  await expect(sheet.getByText("You can mark today and yesterday.")).toBeVisible();

  await signIn(page, owner.email, TEST_PASSWORD);
  await page.goto("/staff-attendance/month");
  const month = inMain(page);
  await expect(month.getByText("This counts days. It does not change anyone's pay.")).toBeVisible();
  await expect(month.getByText("Raju Cook").filter({ visible: true })).toBeVisible();
  await expectAccessible(page);
  const downloading = page.waitForEvent("download");
  await month.getByRole("link", { name: "Download (CSV)" }).click();
  const file = await readFile(await (await downloading).path(), "utf8");
  expect(file).toMatch(/Raju Cook,Cook,.*H/);

  // Beside a salary, for information.
  await page.goto("/expenses");
  await inMain(page).getByRole("button", { name: "Record expense" }).click();
  await page.getByLabel(/^What was it for/).selectOption("salary");
  await page.getByLabel(/^Who was paid/).selectOption({ label: "Raju Cook" });
  // On the 1st there are no earlier days left unmarked.
  await expect(page.getByText(/1 half day( · \d+ days? not marked)?/)).toBeVisible();
});
