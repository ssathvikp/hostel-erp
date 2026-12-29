import { expect, test } from "@playwright/test";

import { createUserFactory, TEST_PASSWORD } from "../support/supabase";
import { expectAccessible, signIn } from "./helpers";

const factory = createUserFactory();
test.afterAll(() => factory.cleanup());

test("a visitor sees what this is, and someone signed in goes to work", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Every bed, every rupee, every day.",
  );
  await expectAccessible(page);
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);

  const board = page.getByRole("region", { name: "Try the bed board" });
  await expect(board.getByText("₹25,500")).toBeVisible();
  await board.getByRole("button", { name: "Bed 102-B, taken, rent overdue" }).click();
  await expect(board.getByRole("status")).toHaveText("Bed 102-B: ₹8,500 received. Receipt made.");
  await expect(board.getByText("₹17,000")).toBeVisible();

  await page.getByRole("button", { name: "తెలుగు" }).click();
  await expect(page.getByText("నమస్తే Ravi")).toBeVisible();
  await expectAccessible(page);
  expect(await overflow()).toBeLessThanOrEqual(0);

  await page.getByRole("link", { name: "Set up your hostel" }).first().click();
  await expect(page).toHaveURL(/\/signup$/);

  const owner = await factory.createUser();
  await factory.createHostel(owner.id);
  await signIn(page, owner.email, TEST_PASSWORD);
  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/);
});
