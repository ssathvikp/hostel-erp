import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { feeFixtures, monthStart } from "../support/fees";
import { createUserFactory, TEST_PASSWORD } from "../support/supabase";
import { inMain, signIn } from "./helpers";

/**
 * The owner posts a menu and shares a resident's page; the resident, with no
 * account, reads it, reports a problem and asks a question that staff answer.
 */
const factory = createUserFactory();
const { admin } = factory;

const uploaded: { bucket: string; path: string }[] = [];

test.afterAll(async () => {
  for (const { bucket, path } of uploaded) await admin.storage.from(bucket).remove([path]);
  await factory.cleanup();
});

/** A real 1×1 PNG: uploads are checked by their contents. */
const PHOTO = {
  name: "photo.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  ),
};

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

test("a resident uses their own page from the owner's link", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const owner = await factory.createUser({ fullName: "Home Owner" });
  const hostel = await factory.createHostel(owner.id, { name: "Lakeview PG" });
  const fees = feeFixtures(admin, () => owner);
  const residentId = await fees.resident(hostel.id, { full_name: "Meera Iyer" });
  await fees.stay(hostel.id, residentId, await fees.bed(hostel.id), monthStart(-1));

  await signIn(page, owner.email, TEST_PASSWORD);
  await page.goto("/notices");
  await inMain(page)
    .getByLabel(/^Title/)
    .fill("This week's food menu");
  await inMain(page)
    .getByLabel(/^Message/)
    .fill("Monday: idli\nTuesday: poha");
  await inMain(page).getByRole("button", { name: "Post to residents" }).click();
  await expect(inMain(page).getByText("Posted. Residents see it")).toBeVisible();
  await expectAccessible(page);

  await page.goto(`/residents/${residentId}`);
  await inMain(page).getByRole("button", { name: "Make their link" }).click();
  const url = (
    await inMain(page)
      .getByText(/\/home\/[0-9a-f]{48}$/)
      .innerText()
  ).trim();
  await expect(inMain(page).getByRole("link", { name: "Send on WhatsApp" })).toBeVisible();
  await expectAccessible(page);

  const context = await browser.newContext();
  const resident = await context.newPage();
  const path = new URL(url).pathname;
  await resident.goto(path);
  await expect(resident.getByRole("heading", { name: "Hello Meera" })).toBeVisible();
  await expect(resident.getByText(/^Room X\d+$/)).toBeVisible();
  await expectAccessible(resident);
  await resident.getByRole("link", { name: /^Food menu/ }).click();
  await expect(resident.getByText("Tuesday: poha")).toBeVisible();

  await resident.getByRole("link", { name: "← Main menu" }).click();
  await resident.getByRole("link", { name: /^Complaints/ }).click();
  await resident.getByLabel(/^What is it about/).selectOption({ label: "Plumbing" });
  await resident.getByLabel(/^What is wrong/).fill("The bathroom tap leaks all night");
  await resident.getByRole("button", { name: "Report the problem" }).click();
  await expect(resident.getByRole("status")).toContainText(/Complaint #\d+ is reported/);
  await expectAccessible(resident);

  await resident.goto(`${path}?view=questions`);
  await resident.getByLabel(/^Your question/).fill("Can I change rooms next month?");
  await resident.getByRole("button", { name: "Send question" }).click();
  await expect(resident.getByText("Waiting")).toBeVisible();

  await page.goto("/questions");
  await inMain(page)
    .getByLabel(/^Answer/)
    .fill("Yes, from the 1st");
  await inMain(page).getByRole("button", { name: "Send answer" }).click();
  await expect(inMain(page).getByText("No questions waiting")).toBeVisible();
  await expectAccessible(page);

  await resident.reload();
  await expect(resident.getByText("Yes, from the 1st")).toBeVisible();
  await expectAccessible(resident);
  await context.close();
});

test("files, photos, confirming a fix and replacing a link", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const owner = await factory.createUser({ fullName: "Board Owner" });
  const hostel = await factory.createHostel(owner.id, { name: "Hillside PG" });
  const fees = feeFixtures(admin, () => owner);
  const residentId = await fees.resident(hostel.id, { full_name: "Asha Nair" });
  await fees.stay(hostel.id, residentId, await fees.bed(hostel.id), monthStart(-1));
  const { data: token } = await owner.client.rpc("resident_link", { p_resident_id: residentId });

  // A menu that is only a photo, then kept at the top.
  await signIn(page, owner.email, TEST_PASSWORD);
  await page.goto("/notices");
  const board = inMain(page);
  await board.getByLabel(/^Title/).fill("Printed menu");
  await board.getByLabel(/^Photo or PDF/).setInputFiles({
    ...PHOTO,
    buffer: Buffer.from("<script>alert(1)</script>"),
  });
  await board.getByRole("button", { name: "Post to residents" }).click();
  await expect(board.getByText("Upload a PDF, JPG, PNG or WebP file")).toBeVisible();
  await board.getByLabel(/^Photo or PDF/).setInputFiles(PHOTO);
  await board.getByRole("button", { name: "Post to residents" }).click();
  await expect(board.getByText("Posted. Residents see it")).toBeVisible();
  const { data: notice } = await admin
    .from("hostel_notices")
    .select("file_path")
    .eq("hostel_id", hostel.id)
    .single();
  uploaded.push({ bucket: "hostel-notices", path: notice!.file_path! });
  await board.getByRole("button", { name: "Keep Printed menu at the top" }).click();
  await expect(board.getByRole("button", { name: "Unpin Printed menu" })).toBeVisible();

  const context = await browser.newContext();
  const resident = await context.newPage();
  await resident.goto(`/home/${token}`);
  const photo = resident.getByRole("img", { name: /^Photo for Printed menu/ });
  await expect(photo).toBeVisible();
  // It really loads through its signed link.
  await expect
    .poll(() => photo.evaluate((image) => (image as HTMLImageElement).naturalWidth))
    .toBe(1);

  // A complaint with a photo; staff fix it and the resident confirms.
  await resident.goto(`/home/${token}?view=complaints`);
  await resident.getByLabel(/^What is it about/).selectOption({ label: "Plumbing" });
  await resident.getByLabel(/^What is wrong/).fill("The shower has no water");
  await resident.locator('input[type="file"]').setInputFiles(PHOTO);
  await resident.getByRole("button", { name: "Report the problem" }).click();
  await expect(resident.getByRole("status")).toContainText(/Complaint #\d+ is reported/);
  await expect(resident.getByText("A photo could not be saved")).toHaveCount(0);
  const { data: complaint } = await admin
    .from("complaints")
    .select("id, complaint_attachments(path)")
    .eq("resident_id", residentId)
    .single();
  expect(complaint!.complaint_attachments).toHaveLength(1);
  uploaded.push({ bucket: "complaint-files", path: complaint!.complaint_attachments[0].path });
  await owner.client.rpc("set_complaint_status", {
    p_complaint_id: complaint!.id,
    p_status: "resolved",
  });
  await resident.goto(`/home/${token}?view=complaints`);
  await resident.getByRole("button", { name: "Yes, it is fixed" }).click();
  await resident.getByLabel("4").check();
  await resident.getByRole("button", { name: "Close the complaint" }).click();
  await expect(resident.getByText("You rated the fix 4/5.")).toBeVisible();
  await page.goto(`/complaints/${complaint!.id}`);
  await expect(board.getByText("from their resident page")).toBeVisible();

  // Removing the notice takes it off the resident's page at once.
  await page.goto("/notices");
  await board.getByRole("button", { name: "Remove Printed menu" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(board.getByText("Nothing on the board")).toBeVisible();
  await resident.goto(`/home/${token}?view=menu`);
  await expect(resident.getByText("No food menu has been posted yet.")).toBeVisible();

  // Replacing the link stops the old one.
  await page.goto(`/residents/${residentId}`);
  await board.getByRole("button", { name: "Replace link" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Make a new link" }).click();
  await expect(board.getByText("New link made. The old one no longer works.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await resident.goto(`/home/${token}`);
  await expect(resident.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
  await context.close();
});

test("a dead personal link shows nothing", async ({ page }) => {
  await page.goto(`/home/${"0".repeat(48)}`);
  await expect(page.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
});
