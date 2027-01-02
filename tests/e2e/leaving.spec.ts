import { expect, test } from "@playwright/test";

import { todayIst } from "@/lib/validation";

import { daysFromToday, feeFixtures, monthStart } from "../support/fees";
import { createUserFactory, TEST_PASSWORD } from "../support/supabase";
import { expectAccessible, inMain, signIn } from "./helpers";

const { admin, ...factory } = createUserFactory();
test.afterAll(() => factory.cleanup());

test("a resident prints receipts and gives notice; the office confirms the day", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const owner = await factory.createUser({ fullName: "Notice Owner" });
  const hostel = await factory.createHostel(owner.id, { name: "Notice PG" });
  const fees = feeFixtures(admin, () => owner);
  const residentId = await fees.billedResident(hostel.id);
  await fees.generate(hostel.id, monthStart(-1));
  const invoice = (await fees.invoiceFor(residentId, monthStart(-1)))!;
  const { data: payment } = await owner.client
    .from("payments")
    .insert({
      hostel_id: hostel.id,
      invoice_id: invoice.id,
      amount: 400000,
      paid_at: todayIst(),
      mode: "cash",
    })
    .select("number")
    .single();
  const { data: token } = await owner.client.rpc("resident_link", { p_resident_id: residentId });

  const context = await browser.newContext({ locale: "en-IN" });
  const home = await context.newPage();
  await home.goto(`/home/${token}`);
  await home.getByRole("link", { name: /^Rent/ }).click();
  await home.getByRole("link", { name: "See and print your receipts" }).click();
  await expect(home.getByText("Payments received")).toBeVisible();
  await expect(home.getByRole("article")).toContainText("₹4,000");
  await expect(home.getByRole("button", { name: "Print or save as PDF" })).toBeVisible();
  await expectAccessible(home);
  await home.getByRole("link", { name: payment!.number! }).click();
  await expect(home.getByText("Payment receipt")).toBeVisible();
  await expect(home.getByRole("article")).toContainText(invoice.number);

  await home.goto(`/home/${token}`);
  await home.getByRole("link", { name: /^Leaving the hostel/ }).click();
  await home.getByRole("button", { name: "Tell the hostel" }).click();
  await expect(home.getByText("Choose a day from today, within a year.")).toBeVisible();
  await home.getByLabel(/^The day you move out/).fill(daysFromToday(20));
  await home.getByLabel(/^Anything the hostel should know/).fill("Moving for a new job");
  await home.getByRole("button", { name: "Tell the hostel" }).click();
  await expect(home.getByText("has not confirmed yet")).toBeVisible();
  await expectAccessible(home);

  await signIn(page, owner.email, TEST_PASSWORD);
  await page.goto("/occupancy#leaving");
  await expect(inMain(page).getByRole("heading", { name: "Beds opening soon" })).toBeVisible();
  await expectAccessible(page);
  // The resident changes the day while the office is looking at the old one.
  await home.getByLabel(/^The day you move out/).fill(daysFromToday(25));
  await home.getByLabel(/^Anything the hostel should know/).fill("The new job starts later");
  await home.getByRole("button", { name: "Tell the hostel" }).click();
  await expect(home.getByLabel(/^The day you move out/)).toHaveValue("");
  await inMain(page)
    .getByRole("button", { name: /^Confirm that/ })
    .click();
  await expect(inMain(page).getByText("They have changed this")).toBeVisible();
  await page.reload();
  await inMain(page)
    .getByRole("button", { name: /^Confirm that/ })
    .click();
  await expect(inMain(page).getByRole("button", { name: /^Confirm that/ })).toHaveCount(0);

  await page.reload();
  await expect(inMain(page).getByText("The new job starts later")).toBeVisible();
  await expectAccessible(page);
  // The day is not asked for on the resident's record.
  await page.goto(`/residents/${residentId}`);
  await expect(inMain(page).getByRole("button", { name: /^Transfer/ })).toBeVisible();
  await expect(inMain(page).getByRole("heading", { name: "Leaving" })).toHaveCount(0);
  await expectAccessible(page);
  await home.reload();
  await expect(home.getByText("The hostel has confirmed this day")).toBeVisible();
  await expectAccessible(home);

  // A confirmed day can only be undone by the office.
  await page.goto("/occupancy");
  await inMain(page)
    .getByRole("button", { name: /is staying$/ })
    .click();
  await expect(inMain(page).getByRole("heading", { name: "Beds opening soon" })).toHaveCount(0);
  await home.reload();
  await expect(home.getByLabel(/^The day you move out/)).toBeVisible();
  await context.close();
});
