import { expect, test } from "@playwright/test";

import { feeFixtures, monthStart } from "../support/fees";
import { createUserFactory, TEST_PASSWORD } from "../support/supabase";
import { expectAccessible, inMain, signIn } from "./helpers";

/**
 * The owner posts a menu and shares a resident's page; the resident, with no
 * account, reads it, reports a problem and writes a message that staff answer.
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
  await expect(resident.getByText(/^Room X\d+, bed /)).toBeVisible();
  await expectAccessible(resident);
  await resident.getByRole("link", { name: /^Food menu/ }).click();
  await expect(resident.getByText("Tuesday: poha")).toBeVisible();

  await resident.getByRole("link", { name: "Main menu" }).click();
  await resident.getByRole("link", { name: /^Complaints/ }).click();
  await resident.getByLabel(/^What is it about/).selectOption({ label: "Plumbing" });
  await resident.getByLabel(/^What is wrong/).fill("The bathroom tap leaks all night");
  await resident.getByRole("button", { name: "Report the problem" }).click();
  await expect(resident.getByRole("status")).toContainText(/Complaint #\d+ is reported/);
  await expectAccessible(resident);

  // To the office: staff answer, and the reply is on the resident's page.
  await resident.goto(`${path}?view=messages`);
  await resident.getByLabel(/^Your message/).fill("Can I change rooms next month?");
  await resident.getByLabel(/^Photo/).setInputFiles(PHOTO);
  await resident.getByRole("button", { name: "Send message" }).click();
  await expect(resident.getByText("Sent. The reply will appear here.")).toBeVisible();
  await expect(resident.getByRole("img", { name: "Photo from You" })).toBeVisible();
  await expectAccessible(resident);

  await page.goto("/inbox");
  await expect(inMain(page).getByRole("img", { name: "Unread" })).toBeVisible();
  await expectAccessible(page);
  await inMain(page)
    .getByRole("link", { name: /Meera Iyer/ })
    .click();
  await expect(inMain(page).getByRole("img", { name: "Photo from Meera Iyer" })).toBeVisible();
  await inMain(page)
    .getByLabel(/^Reply/)
    .fill("Yes, from the 1st");
  await inMain(page)
    .getByLabel(/^Photo/)
    .setInputFiles(PHOTO);
  await inMain(page).getByRole("button", { name: "Send reply" }).click();
  await expect(inMain(page).getByText("Sent. It is on their page.")).toBeVisible();
  await expect(inMain(page).getByRole("img", { name: /^Photo from/ })).toHaveCount(2);
  await expectAccessible(page);
  await page.goto("/inbox");
  await expect(inMain(page).getByText("Nobody is waiting for a reply")).toBeVisible();

  await resident.goto(path);
  await expect(resident.getByText("New reply from the office")).toBeVisible();
  await resident.getByRole("link", { name: /^Messages/ }).click();
  await expect(resident.getByText("Yes, from the 1st")).toBeVisible();
  await expect(resident.getByRole("img", { name: /^Photo from/ })).toHaveCount(2);
  const { data: sent } = await admin
    .from("resident_thread_messages")
    .select("photo_path")
    .eq("hostel_id", hostel.id)
    .not("photo_path", "is", null);
  for (const { photo_path } of sent!) {
    uploaded.push({ bucket: "message-photos", path: photo_path! });
  }
  await context.close();
});

test("a resident writes to only the owner, behind a PIN", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const owner = await factory.createUser({ fullName: "Private Owner" });
  const hostel = await factory.createHostel(owner.id, { name: "Quiet PG" });
  const warden = await factory.createUser({
    fullName: "Quiet Warden",
    profile: { role: "staff", hostel_id: hostel.id },
  });
  const fees = feeFixtures(admin, () => owner);
  const residentId = await fees.resident(hostel.id, { full_name: "Nila Das" });
  await fees.stay(hostel.id, residentId, await fees.bed(hostel.id), monthStart(-1));
  const { data: token } = await owner.client.rpc("resident_link", { p_resident_id: residentId });

  const context = await browser.newContext();
  const resident = await context.newPage();
  await resident.goto(`/home/${token}?view=messages`);
  await resident.getByRole("link", { name: "Only the owner" }).click();
  await expect(resident.getByText("Staff cannot see this.", { exact: false })).toBeVisible();
  await expect(resident.getByRole("link", { name: "112" })).toBeVisible();
  await expectAccessible(resident);
  await resident.getByLabel(/^Choose a 4-digit PIN/).fill("1111");
  await resident.getByRole("button", { name: "Set PIN" }).click();
  await expect(resident.getByText("That is too easy to guess")).toBeVisible();
  await resident.getByLabel(/^Choose a 4-digit PIN/).fill("7391");
  await resident.getByRole("button", { name: "Set PIN" }).click();
  await resident.getByLabel(/^Your message/).fill("Someone took money from my cupboard");
  await resident.getByRole("button", { name: "Send message" }).click();
  await expect(resident.getByText("Sent. The reply will appear here.")).toBeVisible();
  await expectAccessible(resident);

  // The page refreshes by itself, but never under someone who is writing, even
  // when their half hour is over.
  await resident.clock.install();
  await resident.reload();
  const draft = resident.getByLabel(/^Your message/);
  await draft.fill("There is more to say");
  await context.clearCookies({ name: "home_pin" });
  await resident.clock.runFor(65_000);
  await expect(draft).toHaveValue("There is more to say");
  await draft.fill("");
  await resident.clock.runFor(35_000);
  await expect(resident.getByLabel(/^Your 4-digit PIN/)).toBeVisible();

  // On another phone the link alone is not enough.
  const elsewhere = await browser.newContext();
  const other = await elsewhere.newPage();
  await other.goto(`/home/${token}?view=messages&to=owner`);
  await expect(other.getByText("Someone took money")).toHaveCount(0);
  await other.getByLabel(/^Your 4-digit PIN/).fill("0000");
  await other.getByRole("button", { name: "Open messages" }).click();
  await expect(other.getByText("That PIN is not right.")).toBeVisible();
  await other.getByLabel(/^Your 4-digit PIN/).fill("7391");
  await other.getByRole("button", { name: "Open messages" }).click();
  await expect(other.getByText("Someone took money")).toBeVisible();
  await elsewhere.close();

  // Staff see nothing of it, not even that something is waiting.
  const office = await browser.newContext();
  const staffPage = await office.newPage();
  await signIn(staffPage, warden.email, TEST_PASSWORD);
  await staffPage.goto("/inbox?show=all");
  await expect(inMain(staffPage).getByText("No messages yet")).toBeVisible();
  const refused = await staffPage.goto(`/inbox/${residentId}?with=owner`);
  expect(refused!.status()).toBe(404);
  await office.close();

  await signIn(page, owner.email, TEST_PASSWORD);
  await page.goto("/inbox");
  await expect(inMain(page).getByText("Only you")).toBeVisible();
  await inMain(page)
    .getByRole("link", { name: /Nila Das/ })
    .click();
  await inMain(page)
    .getByLabel(/^Reply/)
    .fill("I will look into it today");
  await inMain(page).getByRole("button", { name: "Send reply" }).click();
  await expect(inMain(page).getByText("Sent. It is on their page.")).toBeVisible();
  await expectAccessible(page);
  await resident.getByLabel(/^Your 4-digit PIN/).fill("7391");
  await resident.getByRole("button", { name: "Open messages" }).click();
  await expect(resident.getByText("I will look into it today")).toBeVisible();
  await context.close();
});

test("a resident reads the page in their language and translates a reply", async ({ browser }) => {
  const owner = await factory.createUser({ fullName: "Language Owner" });
  const hostel = await factory.createHostel(owner.id, { name: "Bhasha PG" });
  const fees = feeFixtures(admin, () => owner);
  const residentId = await fees.resident(hostel.id, { full_name: "Ravi Teja" });
  await fees.stay(hostel.id, residentId, await fees.bed(hostel.id), monthStart(-1));
  const { data: token } = await owner.client.rpc("resident_link", { p_resident_id: residentId });
  await owner.client.rpc("message_resident", {
    p_resident_id: residentId,
    p_audience: "office",
    p_body: "Your rent of 9500 is due",
  });

  // The phone's own language is used until they choose.
  const context = await browser.newContext({ locale: "hi-IN" });
  // Playwright's browser has no translation models, so these stand in for them.
  await context.addInitScript(() => {
    Object.assign(window, {
      LanguageDetector: {
        create: async () => ({ detect: async () => [{ detectedLanguage: "en" }] }),
      },
      Translator: {
        create: async () => ({
          translate: async (text: string) =>
            text.includes("9500") ? "మీ అద్దె 9500 చెల్లించాలి" : "తప్పు 1",
        }),
      },
    });
  });
  const resident = await context.newPage();
  await resident.goto(`/home/${token}`);
  await expect(resident.getByRole("heading", { name: "नमस्ते Ravi" })).toBeVisible();
  await resident.getByRole("button", { name: "తెలుగు" }).click();
  await expect(resident.getByRole("heading", { name: "నమస్తే Ravi" })).toBeVisible();
  await expectAccessible(resident);

  // The choice is kept on every page, and errors follow it too.
  await resident.getByRole("link", { name: /^సందేశాలు/ }).click();
  await expect(resident.getByRole("heading", { name: "సందేశాలు" })).toBeVisible();
  await resident.getByRole("button", { name: "సందేశం పంపండి" }).click();
  await expect(resident.getByText("సందేశం రాయండి")).toBeVisible();

  await resident.getByRole("button", { name: "అనువదించండి" }).click();
  await expect(resident.getByText("మీ అద్దె 9500 చెల్లించాలి")).toBeVisible();
  await resident.getByRole("button", { name: "అసలు సందేశం చూపించండి" }).click();
  await expect(resident.getByText("Your rent of 9500 is due")).toBeVisible();

  // A translation that changes a number is refused.
  await owner.client.rpc("message_resident", {
    p_resident_id: residentId,
    p_audience: "office",
    p_body: "Pay by 5 January",
  });
  await resident.reload();
  await resident
    .getByRole("listitem")
    .filter({ hasText: "Pay by 5 January" })
    .getByRole("button", { name: "అనువదించండి" })
    .click();
  await expect(resident.getByText("అనువదించలేకపోయాం.")).toBeVisible();
  await expect(resident.getByText("Pay by 5 January")).toBeVisible();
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

test("a resident agrees to the privacy notice, withdraws, and agrees again", async ({
  page,
  browser,
}) => {
  const owner = await factory.createUser();
  const hostel = await factory.createHostel(owner.id);
  const fees = feeFixtures(admin, () => owner);
  const residentId = await fees.resident(hostel.id, { full_name: "Uma Nair" });
  await fees.stay(hostel.id, residentId, await fees.bed(hostel.id), monthStart(-1));
  const { data: token } = await owner.client.rpc("resident_link", { p_resident_id: residentId });
  const context = await browser.newContext({ locale: "en-IN" });
  const resident = await context.newPage();
  await resident.goto(`/home/${token}`);
  const panel = resident.getByRole("region", { name: "Your personal data" });
  const withdraw = panel.getByRole("button", { name: "Withdraw my consent" });
  await expect(withdraw).toHaveCount(0);
  await panel.getByRole("button", { name: "I have read it and I agree" }).click();
  await expect(panel.getByText(/^You agreed on .+ to the privacy notice of/)).toBeVisible();

  // It asks first, and keeping it changes nothing.
  await withdraw.click();
  await expect(panel.getByRole("heading", { name: "Withdraw your consent?" })).toBeFocused();
  await expect(panel.getByText(/^Your stay does not change/)).toBeVisible();
  await expectAccessible(resident);
  await panel.getByRole("button", { name: "Keep my consent" }).click();
  await withdraw.click();
  await panel.getByRole("button", { name: "Yes, withdraw" }).click();
  await expect(panel.getByText(/^You withdrew your consent on/)).toBeVisible();
  await expect(withdraw).toHaveCount(0);
  await expectAccessible(resident);

  // The office is told, until they agree again.
  await signIn(page, owner.email, TEST_PASSWORD);
  await page.goto(`/residents/${residentId}`);
  const told = inMain(page).getByText(/^Withdrew their privacy consent on/);
  await expect(told).toBeVisible();

  await panel.getByRole("button", { name: "I have read it and I agree" }).click();
  await expect(panel.getByText(/^You agreed on/)).toBeVisible();
  await page.reload();
  await expect(inMain(page).getByRole("heading", { name: "Username and password" })).toBeVisible();
  await expect(told).toHaveCount(0);
  const { data: rows } = await admin
    .from("resident_consents")
    .select("withdrawn_at")
    .eq("resident_id", residentId)
    .order("given_at");
  expect(rows!.map((row) => row.withdrawn_at !== null)).toEqual([true, false]);
  await context.close();
});
