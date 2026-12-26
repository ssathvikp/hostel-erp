import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { feeFixtures, monthStart } from "../support/fees";
import { createUserFactory, TEST_PASSWORD } from "../support/supabase";
import { inMain, signIn } from "./helpers";

/**
 * Rent by UPI: the owner enters the UPI ID, the resident says they paid with
 * a screenshot, staff confirm it, and the resident gets a receipt number.
 */
const factory = createUserFactory();
const { admin } = factory;
let hostelId: string | null = null;

test.afterEach(async () => {
  if (hostelId) {
    const { data } = await admin
      .from("upi_claims")
      .select("proof_path")
      .eq("hostel_id", hostelId)
      .not("proof_path", "is", null);
    const paths = (data ?? []).map((row) => row.proof_path!);
    if (paths.length > 0) await admin.storage.from("payment-proofs").remove(paths);
  }
  await factory.cleanup();
  if (hostelId) await admin.from("file_deletions").delete().like("path", `${hostelId}/%`);
});

/** A real 1×1 PNG: uploads are checked by their contents. */
const SCREENSHOT = {
  name: "payment.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  ),
};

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

test("rent paid by UPI is confirmed by staff, or refused with a reason", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(150_000);
  const owner = await factory.createUser({ fullName: "Upi Owner" });
  const hostel = await factory.createHostel(owner.id, { name: "Sunrise PG" });
  hostelId = hostel.id;
  const staff = await factory.createUser({
    fullName: "Suresh Warden",
    profile: { role: "staff", hostel_id: hostel.id },
  });
  const fees = feeFixtures(admin, () => owner);
  await fees.setRate(hostel.id, "single", 800000, monthStart(-3));
  const residentId = await fees.resident(hostel.id, { full_name: "Meera Iyer" });
  await fees.stay(hostel.id, residentId, await fees.bed(hostel.id), monthStart(-1));
  await fees.generate(hostel.id, monthStart(-1));
  const { data: token } = await owner.client.rpc("resident_link", { p_resident_id: residentId });

  // The owner sets it up.
  await signIn(page, owner.email, TEST_PASSWORD);
  await page.goto("/settings/payments");
  const settings = inMain(page);
  await settings.getByLabel(/^UPI ID/).fill("not a upi id");
  await settings.getByLabel(/^Name shown/).fill("SUNRISE PG");
  await settings.getByRole("button", { name: "Save UPI ID" }).click();
  await expect(settings.getByText("Enter a UPI ID such as sunrisepg@okaxis")).toBeVisible();
  await settings.getByLabel(/^UPI ID/).fill("sunrise@okaxis");
  await settings.getByRole("button", { name: "Save UPI ID" }).click();
  await expect(settings.getByText("Saved. Residents see it")).toBeVisible();
  await expect(settings.getByRole("img", { name: /^QR code to pay 1 rupee/ })).toBeVisible();
  await expectAccessible(page);

  // The resident pays and says so.
  const residentContext = await browser.newContext({
    viewport: page.viewportSize() ?? undefined,
  });
  const resident = await residentContext.newPage();
  await resident.goto(`/home/${token}`);
  await resident.getByRole("link", { name: /^Rent ₹8,000 overdue/ }).click();
  await expect(resident.getByRole("heading", { name: "Rent", exact: true })).toBeVisible();
  const pay = resident.locator('a[href^="upi://pay?"]');
  await expect(pay).toHaveAttribute("href", /pa=sunrise%40okaxis&pn=SUNRISE%20PG&am=8000\.00/);
  if (info.project.name === "mobile") await expect(pay).toBeVisible();
  else {
    await expect(pay).toBeHidden();
    await expect(resident.getByRole("img", { name: /^QR code to pay your rent/ })).toBeVisible();
  }
  await expectAccessible(resident);

  await resident.getByLabel(/^UPI reference/).fill("123");
  await resident.getByRole("button", { name: "I have paid" }).click();
  await expect(resident.getByText("The UPI reference is 12 digits. Your UPI app")).toBeVisible();
  await resident.getByLabel(/^UPI reference/).fill("4123 4567 8901");
  await resident.getByLabel(/^Screenshot/).setInputFiles({
    ...SCREENSHOT,
    buffer: Buffer.from("<script>alert(1)</script>"),
  });
  await resident.getByRole("button", { name: "I have paid" }).click();
  await expect(resident.getByText("Upload a JPG, PNG or WebP photo")).toBeVisible();
  await resident.getByLabel(/^Screenshot/).setInputFiles(SCREENSHOT);
  await resident.getByRole("button", { name: "I have paid" }).click();
  await expect(resident.getByText("Sent. The hostel will check its bank")).toBeVisible();
  await expect(resident.getByText("You do not need to pay again")).toBeVisible();
  await expect(resident.getByRole("button", { name: "I have paid" })).toHaveCount(0);

  // Staff see it, with the screenshot, and say it did not arrive.
  const staffContext = await browser.newContext({ viewport: page.viewportSize() ?? undefined });
  const desk = await staffContext.newPage();
  await signIn(desk, staff.email, TEST_PASSWORD);
  await desk.goto("/fees");
  await inMain(desk).getByRole("link", { name: "UPI to confirm (1)" }).click();
  const list = inMain(desk);
  await expect(list.getByText("412345678901")).toBeVisible();
  const picture = list.getByRole("img", { name: /^Screenshot from Meera Iyer/ });
  await expect(picture).toBeVisible();
  // It really loads through its signed link.
  await expect
    .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await expectAccessible(desk);
  await list.getByRole("button", { name: /^Not received/ }).click();
  await desk.getByRole("button", { name: "The reference is wrong" }).click();
  await desk.getByRole("button", { name: "Mark not received" }).click();
  await expect(list.getByText("No UPI payments to confirm")).toBeVisible();

  // The resident reads why and sends it again.
  await resident.goto(`/home/${token}?view=rent`);
  await expect(resident.getByText("The reference is wrong")).toBeVisible();
  await resident.getByLabel(/^UPI reference/).fill("412345678902");
  await resident.getByLabel(/^Screenshot/).setInputFiles(SCREENSHOT);
  await resident.getByRole("button", { name: "I have paid" }).click();
  await expect(resident.getByText("Sent. The hostel will check its bank")).toBeVisible();

  await desk.goto("/fees/upi");
  await expect(list.getByText("This screenshot was sent before.")).toBeVisible();
  await list.getByRole("button", { name: /^Received: ₹8,000 from Meera Iyer/ }).click();
  await desk.getByRole("button", { name: "Record payment" }).click();
  await expect(list.getByText("No UPI payments to confirm")).toBeVisible();
  await list.getByRole("link", { name: "Received", exact: true }).click();
  await expect(list.getByText(/Received: Suresh Warden/)).toBeVisible();

  await resident.goto(`/home/${token}?view=rent`);
  await expect(resident.getByText(/RCT\//)).toBeVisible();
  await expectAccessible(resident);
  await residentContext.close();
  await staffContext.close();
});
