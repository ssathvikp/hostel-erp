import { expect, test, type Page } from "@playwright/test";

import { feeFixtures, monthStart } from "../support/fees";
import { createUserFactory, TEST_PASSWORD } from "../support/supabase";
import { inMain, signIn } from "./helpers";

/** What people paste, such as a link or a long email, never breaks a phone's layout. */
const factory = createUserFactory();
const { admin } = factory;

test.afterAll(async () => {
  await factory.cleanup();
});

const word = "x".repeat(110);
const link = `https://example.com/${"photo-of-the-tap-".repeat(12)}`;

/** Words that reach past the screen, or past the block they sit in. */
function spills(page: Page) {
  return page.evaluate(() => {
    const found: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth) found.push("the page scrolls sideways");
    for (const element of document.querySelectorAll("main :is(h1, h2, h3, p, dt, dd, li)")) {
      if (element.closest(".sr-only") || element.clientWidth === 0) continue;
      const right = element.getBoundingClientRect().right;
      if (right > innerWidth + 1 || element.scrollWidth > element.clientWidth + 1) {
        found.push(`${element.tagName}: ${element.textContent?.slice(0, 40)}`);
      }
    }
    return found;
  });
}

test("long unbroken text wraps on a resident's profile and a complaint", async ({ page }) => {
  const owner = await factory.createUser();
  const hostel = await factory.createHostel(owner.id);
  const fees = feeFixtures(admin, () => owner);
  const residentId = await fees.resident(hostel.id, {
    full_name: word,
    email: `${word}@example.com`,
    guardian_name: word,
    permanent_address: link,
    notes: link,
  });
  await fees.stay(hostel.id, residentId, await fees.bed(hostel.id), monthStart(-1));
  const { data: category } = await admin
    .from("complaint_categories")
    .select("id")
    .eq("hostel_id", hostel.id)
    .limit(1)
    .single();
  const { data: complaintId, error } = await owner.client.rpc("raise_complaint", {
    p_hostel_id: hostel.id,
    p_category_id: category!.id,
    p_title: word,
    p_description: link,
    p_area: "Terrace",
    p_resident_id: residentId,
  });
  if (error) throw error;

  await signIn(page, owner.email, TEST_PASSWORD);
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/residents/${residentId}`);
    await expect(inMain(page).getByText(`${word}@example.com`)).toBeVisible();
    expect(await spills(page), `profile at ${width}`).toEqual([]);
    await page.goto(`/complaints/${complaintId}`);
    await expect(inMain(page).getByText(link).first()).toBeVisible();
    expect(await spills(page), `complaint at ${width}`).toEqual([]);
  }
});
