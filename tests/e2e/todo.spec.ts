import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { createUserFactory, TEST_PASSWORD } from "../support/supabase";
import { inMain, signIn } from "./helpers";

/** Complaints on the dashboard: "To Do & important info" while one is open, and the week's counts. */
const factory = createUserFactory();
const { admin } = factory;

test.afterAll(async () => {
  await factory.cleanup();
});

test("the dashboard leads to complaints while there are any", async ({ page }) => {
  test.setTimeout(90_000);
  const owner = await factory.createUser({ fullName: "To Do Owner" });
  const hostel = await factory.createHostel(owner.id, { name: "Morning PG" });
  const warden = await factory.createUser({
    fullName: "Morning Warden",
    profile: { role: "staff", hostel_id: hostel.id },
  });

  await signIn(page, warden.email, TEST_PASSWORD);
  await page.goto("/dashboard");
  const section = inMain(page).getByRole("region", { name: "To Do & important info" });
  await expect(inMain(page).getByRole("heading", { name: "Beds today" })).toBeVisible();
  await expect(inMain(page).getByText("Recent activity")).toBeVisible();
  await expect(section).toHaveCount(0);

  const { data: category } = await admin
    .from("complaint_categories")
    .select("id")
    .eq("hostel_id", hostel.id)
    .eq("name", "Plumbing")
    .single();
  const raised: string[] = [];
  for (const title of ["Tap leaks", "Drain is blocked"]) {
    const { data, error } = await owner.client.rpc("raise_complaint", {
      p_hostel_id: hostel.id,
      p_category_id: category!.id,
      p_title: title,
      p_priority: "normal",
      p_area: "Terrace",
    });
    expect(error).toBeNull();
    raised.push(data as string);
  }

  await page.reload();
  const link = section.getByRole("link", { name: "Complaints 2 not fixed yet" });
  await expect(link).toBeVisible();
  const week = inMain(page).getByRole("region", { name: "Weekly complaints" });
  await expect(week.getByRole("link", { name: "Raised this week 2" })).toBeVisible();
  await expect(week.getByRole("link", { name: "In progress now 2" })).toBeVisible();
  await expect(week.getByRole("link", { name: "Finished this week 0" })).toBeVisible();
  await expect(inMain(page).getByText(/past their target|waiting for a worker/i)).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await link.click();
  await expect(page).toHaveURL(/\/complaints$/);
  const progress = inMain(page).getByRole("link", { name: /^In progress/ });
  const finished = inMain(page).getByRole("link", { name: /^Finished/ });
  await expect(progress).toContainText("2");
  await expect(inMain(page).getByText("Tap leaks")).toBeVisible();

  // Each button opens its list, and one tap moves a complaint to the other.
  await progress.click();
  await inMain(page).getByRole("button", { name: "Finished: Tap leaks" }).click();
  await expect(progress).toContainText("1");
  await expect(finished).toContainText("1");
  await finished.click();
  await inMain(page).getByRole("button", { name: "Not finished: Tap leaks" }).click();
  await expect(inMain(page).getByText("Nothing finished yet")).toBeVisible();

  // Work on hold can be finished too.
  const { error: holdError } = await owner.client.rpc("set_complaint_status", {
    p_complaint_id: raised[1],
    p_status: "on_hold",
    p_note: "Waiting for a part.",
  });
  expect(holdError).toBeNull();
  await progress.click();
  for (const title of ["Tap leaks", "Drain is blocked"]) {
    await inMain(page)
      .getByRole("button", { name: `Finished: ${title}` })
      .click();
    await expect(inMain(page).getByText(title)).toHaveCount(0);
  }
  await expect(inMain(page).getByText("No complaints in progress")).toBeVisible();

  // On a phone, messages are one tap away and every name fits.
  await page.setViewportSize({ width: 320, height: 640 });
  const tabs = page.getByRole("navigation", { name: "Main sections" });
  expect(await tabs.evaluate((nav) => nav.scrollWidth <= nav.clientWidth)).toBe(true);
  await tabs.getByRole("link", { name: "Messages" }).click();
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(tabs.getByRole("listitem").last()).toContainText("More");

  await page.goto("/dashboard");
  await expect(inMain(page).getByText("Recent activity")).toBeVisible();
  await expect(section).toHaveCount(0);
  await expect(week.getByRole("link", { name: "In progress now 0" })).toBeVisible();
  await week.getByRole("link", { name: "Finished this week 2" }).click();
  await expect(page).toHaveURL(/\/complaints\?show=finished$/);
});
