import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { feeFixtures, monthStart } from "../support/fees";
import { randomMobile } from "../support/residents";
import { createUserFactory, TEST_PASSWORD } from "../support/supabase";
import { inMain, signIn } from "./helpers";

/**
 * Running a hostel day to day (EP-11, EP-12): inviting staff, spending,
 * visitors, food, the roll call, messages, and moving in from a spreadsheet.
 */
const factory = createUserFactory();
const { admin } = factory;

test.afterAll(factory.cleanup);

const csv = (name: string, lines: string[]) => ({
  name,
  mimeType: "text/csv",
  buffer: Buffer.from(lines.join("\r\n")),
});

async function expectAccessible(page: Page) {
  // Next.js can stream the title in just after the page.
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

test("an owner invites a warden, who joins, and turns the access off", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const owner = await factory.createUser({ fullName: "Invite Owner" });
  const hostel = await factory.createHostel(owner.id, { name: "Invite PG" });
  await signIn(page, owner.email, TEST_PASSWORD);
  await page.goto("/settings/staff");
  const main = inMain(page);
  const email = `warden-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  await main.locator("#invite-name").fill("Sita Rao");
  await main.getByLabel(/^Email/).fill(email);
  await main.getByRole("button", { name: "Make invitation" }).click();
  const url = await main.getByText(/\/invite\/[0-9a-f]{48}$/).innerText();
  await expect(main.getByText(email)).toBeVisible();

  const context = await browser.newContext();
  const warden = await context.newPage();
  await warden.goto(new URL(url.trim()).pathname);
  await expect(warden.getByRole("heading", { name: "Join Invite PG" })).toBeVisible();
  await expectAccessible(warden);
  await warden.getByLabel(/^Choose a password/).fill(TEST_PASSWORD);
  await warden.getByLabel(/I agree to the/).check();
  await warden.getByRole("button", { name: "Create my account" }).click();
  await warden.waitForURL("**/dashboard");
  const { data: profile } = await admin
    .from("profiles")
    .select("id")
    .eq("hostel_id", hostel.id)
    .eq("role", "staff")
    .single();
  factory.track(profile!.id);
  // Staff settings, pay and import are not theirs to open.
  await warden.goto("/settings/staff");
  await expect(warden.getByRole("heading", { name: "Sign-ins" })).toHaveCount(0);

  await page.reload();
  await main.getByRole("button", { name: "Turn off access for Sita Rao" }).click();
  await expect(main.getByRole("button", { name: "Turn on access for Sita Rao" })).toBeVisible();
  await warden.goto("/dashboard");
  await expect(warden.getByText("The owner may have turned your access off.")).toBeVisible();
  await context.close();
});

test("an owner imports rooms and residents, and mistakes save nothing", async ({ page }) => {
  const owner = await factory.createUser({ fullName: "Import Owner" });
  const hostel = await factory.createHostel(owner.id, { name: "Import PG" });
  await signIn(page, owner.email, TEST_PASSWORD);
  await page.goto("/settings/import");
  const rooms = inMain(page).getByRole("region", { name: "1. Rooms" });
  await rooms
    .getByLabel(/^CSV file/)
    .setInputFiles(
      csv("rooms.csv", ["room_number,floor,beds", "101,one,2", "102,1,99", "103,1,2"]),
    );
  await rooms.getByRole("button", { name: "Import rooms" }).click();
  await expect(rooms.getByText("Nothing was imported.")).toBeVisible();
  await expect(rooms.getByText(/^Line 3:/)).toBeVisible();

  await rooms
    .getByLabel(/^CSV file/)
    .setInputFiles(csv("rooms.csv", ["room_number,floor,beds", "101,1,2", "102,1,1"]));
  await rooms.getByRole("button", { name: "Import rooms" }).click();
  await expect(rooms.getByText("2 rooms added with their beds.")).toBeVisible();

  const residents = inMain(page).getByRole("region", { name: "2. Residents" });
  await residents
    .getByLabel(/^CSV file/)
    .setInputFiles(
      csv("residents.csv", [
        "full_name,phone,gender,dob,id_proof_type,id_proof_number,permanent_address,joining_date,room_number",
        `Asha Rao,${randomMobile()},Female,15/08/2003,Aadhaar,2345 6789 ${String(Date.now() % 10000).padStart(4, "0")},"12, MG Road",01/06/2026,101`,
      ]),
    );
  await residents.getByRole("button", { name: "Import residents" }).click();
  await expect(residents.getByText("1 resident added, 1 with a bed.")).toBeVisible();
  const { data } = await admin
    .from("residents")
    .select("full_name, dob, id_proof_last4")
    .eq("hostel_id", hostel.id);
  expect(data).toEqual([
    { full_name: "Asha Rao", dob: "2003-08-15", id_proof_last4: expect.stringMatching(/^.{4}$/) },
  ]);
});

test("a day at the hostel: expense, visitor, food, roll call, messages", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const owner = await factory.createUser({ fullName: "Day Owner" });
  const hostel = await factory.createHostel(owner.id, { name: "Day PG" });
  const fees = feeFixtures(admin, () => owner);
  const residentId = await fees.resident(hostel.id, { full_name: "Meera Iyer" });
  await fees.stay(hostel.id, residentId, await fees.bed(hostel.id), monthStart(-1));
  const { data: token } = await owner.client.rpc("resident_link", { p_resident_id: residentId });
  await signIn(page, owner.email, TEST_PASSWORD);
  const main = inMain(page);

  await test.step("record and void an expense", async () => {
    await page.goto("/expenses");
    await main.getByRole("button", { name: "Record expense" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/^Amount/).fill("500");
    await dialog.getByLabel(/^Paid to/).fill("Vegetable shop");
    await dialog.getByRole("button", { name: "Record", exact: true }).click();
    await expect(main.getByRole("cell", { name: "Vegetable shop" })).toBeVisible();
    await main.getByRole("button", { name: /^Void ₹500/ }).click();
    await dialog.getByLabel(/^Reason/).fill("Entered twice");
    await dialog.getByRole("button", { name: "Void", exact: true }).click();
    await expect(main.getByText("Void: Entered twice")).toBeVisible();
  });

  await test.step("sign a visitor in and out", async () => {
    await page.goto("/visitors");
    await main.getByLabel(/^Name/).fill("Uncle Raj");
    await main.getByLabel(/^Mobile/).fill("9876543210");
    await main.getByLabel(/^Visiting/).selectOption({ index: 1 });
    await main.getByRole("button", { name: "Sign in visitor" }).click();
    await expect(main.getByRole("link", { name: "Meera Iyer" })).toBeVisible();
    await main.getByRole("button", { name: "Sign out Uncle Raj" }).click();
    await expect(main.getByText("No visitors inside")).toBeVisible();
  });

  await test.step("save the week's food; the resident skips a meal and agrees to the notice", async () => {
    await page.goto("/mess");
    for (const box of await main.getByLabel("Dinner").all()) await box.fill("Rice and dal");
    await main.getByRole("button", { name: "Save menu" }).click();
    await expect(main.getByText("Menu saved.")).toBeVisible();

    const context = await browser.newContext();
    const resident = await context.newPage();
    await resident.goto(`/home/${token}`);
    await resident.getByRole("button", { name: "I have read it and I agree" }).click();
    await expect(resident.getByRole("region", { name: "Your personal data" })).toHaveCount(0);
    await resident.goto(`/home/${token}?view=menu`);
    await expectAccessible(resident);
    await resident
      .getByRole("button", { name: /^Skip Dinner/ })
      .first()
      .click();
    await expect(resident.getByRole("button", { name: /^Skipping. Undo/ })).toBeVisible();
    await context.close();

    await page.goto("/mess");
    await main.getByRole("link", { name: "Day after" }).click();
    await expect(main.getByText("1 skipping")).toBeVisible();
    await main.getByRole("link", { name: "Day before" }).click();
    await main.getByRole("link", { name: "Mark who ate Dinner" }).click();
    await main.getByRole("button", { name: "Save dinner" }).click();
    await expect(main.getByText("Dinner saved: 1 ate.")).toBeVisible();
  });

  await test.step("take the roll call", async () => {
    await page.goto("/attendance");
    await main.getByRole("radio", { name: "Absent" }).check();
    await main.getByRole("button", { name: "Save roll call" }).click();
    await expect(main.getByText("Roll call saved for 1 resident.")).toBeVisible();
    await expect(main.getByText(/Absent: 1/)).toBeVisible();
  });

  await test.step("turn receipts on", async () => {
    await page.goto("/settings/messages");
    await main.getByLabel("Payment receipts to residents").check();
    await main.getByRole("button", { name: "Save" }).click();
    await expect(main.getByText("Message settings saved.")).toBeVisible();
    await page.reload();
    await expect(main.getByLabel("Payment receipts to residents")).toBeChecked();
  });

  await test.step("the resident's record shows the consent", async () => {
    await page.goto(`/residents/${residentId}`);
    await expect(main.getByText(/Agreed to the .* on their own page/)).toBeVisible();
  });
});
