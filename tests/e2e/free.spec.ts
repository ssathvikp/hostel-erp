import { expect, test } from "@playwright/test";

import { setFreeForAll } from "../support/billing";
import { createUserFactory, TEST_PASSWORD } from "../support/supabase";
import { inMain, signIn } from "./helpers";

/** What an owner sees while Hostel ERP is free for everyone. */
const factory = createUserFactory();
const { admin } = factory;

test.beforeAll(async () => {
  await setFreeForAll(admin, true);
});

test.afterAll(async () => {
  await setFreeForAll(admin, false);
  await factory.cleanup();
});

test("an owner whose trial ended long ago works, and sees no price or trial", async ({ page }) => {
  const owner = await factory.createUser({ fullName: "Free Owner" });
  await factory.createHostel(owner.id, { name: "Free PG" });
  await admin
    .from("subscriptions")
    .update({ trial_ends_at: new Date(Date.now() - 86_400_000 * 365).toISOString() })
    .eq("owner_id", owner.id);

  await signIn(page, owner.email, TEST_PASSWORD);
  await page.goto("/rooms/new");
  await expect(inMain(page).getByRole("region", { name: "Billing notice" })).toHaveCount(0);
  await page.getByLabel(/^Room number/).fill("101");
  await page.getByLabel(/^Floor/).fill("1");
  await page.getByLabel(/^Sharing type/).selectOption("single");
  await page.getByRole("button", { name: "Create room" }).click();
  await expect(page).toHaveURL(/\/rooms\?/);

  await page.goto("/settings/hostel");
  await expect(inMain(page).getByRole("link", { name: "Staff", exact: true })).toBeVisible();
  await expect(inMain(page).getByRole("link", { name: "Billing" })).toHaveCount(0);

  await page.goto("/settings/billing");
  await expect(
    inMain(page).getByText(/free at the moment\. There is nothing to pay/),
  ).toBeVisible();
  await expect(inMain(page).getByText(/trial|₹/i)).toHaveCount(0);
});
