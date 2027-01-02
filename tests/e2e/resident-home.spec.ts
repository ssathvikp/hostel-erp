import { expect, test } from "@playwright/test";

import { hi } from "@/features/resident-home/i18n/hi";
import { te } from "@/features/resident-home/i18n/te";

import { daysFromToday, feeFixtures, monthStart } from "../support/fees";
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
  // With no weekly menu saved, the posted one is read without opening anything.
  await expect(resident.getByText("Tuesday: poha")).toBeVisible();
  await expect(resident.getByRole("region", { name: "Notices" })).toHaveCount(0);
  await expectAccessible(resident);
  await resident.getByRole("link", { name: /^Food menu/ }).click();
  await expect(
    resident.getByRole("heading", { level: 1, name: "Food menu", exact: true }),
  ).toBeVisible();
  await expect(resident.getByText("Tuesday: poha")).toBeVisible();

  await resident.getByRole("link", { name: "Main menu" }).click();
  await resident.getByRole("link", { name: /^Complaints/ }).click();
  await resident.getByLabel(/^What is it about/).selectOption({ label: "Plumbing" });
  await resident.getByLabel(/^What is wrong/).fill("The bathroom tap leaks all night");
  await resident.getByRole("button", { name: "Report the problem" }).click();
  await expect(resident.getByRole("status")).toContainText(/Complaint #\d+ is reported/);
  await expectAccessible(resident);

  // To the office: staff answer, and the reply is on the resident's page.
  await resident.goto(path);
  await expect(resident.getByRole("link", { name: /^Messages/ })).toContainText(
    "Message the hostel office",
  );
  await resident.getByRole("link", { name: /^Messages/ }).click();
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

test("a resident writes to the office only; an old private message stays with the owner", async ({
  page,
  browser,
}) => {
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

  // An old link to the owner's messages opens the one conversation there is.
  const context = await browser.newContext();
  const resident = await context.newPage();
  await resident.goto(`/home/${token}?view=messages&to=owner`);
  await expect(resident.getByLabel(/^Your message/)).toBeVisible();
  await expect(resident.getByRole("link", { name: "Only the owner" })).toHaveCount(0);
  await expect(resident.getByLabel(/PIN/)).toHaveCount(0);
  await expectAccessible(resident);
  await resident.getByLabel(/^Your message/).fill("My cupboard lock is broken");
  await resident.getByRole("button", { name: "Send message" }).click();
  await expect(resident.getByText("Sent. The reply will appear here.")).toBeVisible();

  await signIn(page, owner.email, TEST_PASSWORD);
  await page.goto("/inbox");
  await inMain(page)
    .getByRole("link", { name: /Nila Das/ })
    .click();
  await expect(inMain(page).getByText("My cupboard lock is broken")).toBeVisible();
  // Nothing private was ever written, so there is nothing to switch to.
  const readers = inMain(page).getByRole("navigation", { name: "Who reads this" });
  await expect(readers).toHaveCount(0);

  // The page refreshes by itself, but never under someone who is writing.
  await resident.clock.install();
  await resident.reload();
  const draft = resident.getByLabel(/^Your message/);
  await draft.fill("There is more to say");
  await owner.client.rpc("message_resident", {
    p_resident_id: residentId,
    p_audience: "office",
    p_body: "I will look into it today",
  });
  await resident.clock.runFor(65_000);
  await expect(draft).toHaveValue("There is more to say");
  await expect(resident.getByText("I will look into it today")).toHaveCount(0);
  await draft.fill("");
  await resident.clock.runFor(35_000);
  await expect(resident.getByText("I will look into it today")).toBeVisible();
  await context.close();

  // Written to the owner alone, before that was taken off the page.
  const { data: session, error: pinError } = await admin.rpc("resident_home_set_pin", {
    p_token: token!,
    p_pin: "7391",
  });
  expect(pinError).toBeNull();
  const { error: sendError } = await admin.rpc("resident_home_send", {
    p_token: token!,
    p_audience: "owner",
    p_session: session!,
    p_body: "Someone took money from my cupboard",
  });
  expect(sendError).toBeNull();

  await page.goto("/inbox");
  await inMain(page)
    .getByRole("link", { name: /Nila Das/ })
    .filter({ hasText: "Only you" })
    .click();
  await expect(inMain(page).getByText("Someone took money from my cupboard")).toBeVisible();
  await expect(inMain(page).getByRole("textbox")).toHaveCount(0);
  await expect(inMain(page).getByRole("button", { name: /^Send/ })).toHaveCount(0);
  await expectAccessible(page);
  await readers.getByRole("link", { name: "Office" }).click();
  await expect(inMain(page).getByText("My cupboard lock is broken")).toBeVisible();
  await expect(inMain(page).getByLabel(/^Reply/)).toBeVisible();
  await expect(readers.getByRole("link", { name: "Only you" })).toBeVisible();

  // Staff see nothing of it, not even that it is there.
  const office = await browser.newContext();
  const staffPage = await office.newPage();
  await signIn(staffPage, warden.email, TEST_PASSWORD);
  await staffPage.goto("/inbox?show=all");
  await expect(inMain(staffPage).getByRole("link", { name: /Nila Das/ })).toHaveCount(1);
  await expect(inMain(staffPage).getByText("Only you")).toHaveCount(0);
  const refused = await staffPage.goto(`/inbox/${residentId}?with=owner`);
  expect(refused!.status()).toBe(404);
  await office.close();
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
  const context = await browser.newContext({
    locale: "hi-IN",
    storageState: { cookies: [], origins: [] },
  });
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
  const welcome = resident.getByRole("dialog", { name: hi["Choose your language"] });
  await expect(welcome).toBeVisible();
  await expect(welcome.getByText(hi["You can change this any time in Settings."])).toBeVisible();
  await expect(resident.getByText("नमस्ते Ravi")).toBeVisible();
  for (const name of ["English", "हिन्दी", "తెలుగు", "தமிழ்"]) {
    await expect(welcome.getByRole("button", { name, exact: true })).toBeVisible();
  }
  await expectAccessible(resident);
  await welcome.getByRole("button", { name: "తెలుగు" }).click();
  await expect(resident.getByRole("heading", { name: "నమస్తే Ravi" })).toBeVisible();
  await expect(resident.getByRole("dialog")).toHaveCount(0);
  // Asked once, and the buttons are not left on the main page.
  await resident.reload();
  await expect(resident.getByRole("heading", { name: "నమస్తే Ravi" })).toBeVisible();
  await expect(resident.getByRole("dialog")).toHaveCount(0);
  await expect(resident.getByRole("button", { name: "हिन्दी" })).toHaveCount(0);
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

  // Settings changes it again.
  await resident.goto(`/home/${token}`);
  await resident.getByRole("link", { name: new RegExp(`^${te["Settings"]}`) }).click();
  await expect(resident.getByRole("region", { name: te["Language"] })).toBeVisible();
  await expectAccessible(resident);
  await resident.getByRole("button", { name: "हिन्दी" }).click();
  await expect(resident.getByRole("heading", { level: 1, name: hi["Settings"] })).toBeVisible();
  await resident.goto(`/home/${token}`);
  await expect(resident.getByRole("heading", { name: "नमस्ते Ravi" })).toBeVisible();
  await context.close();

  // Closed without choosing, it keeps the phone's language and does not return.
  const closing = await browser.newContext({
    locale: "en-IN",
    storageState: { cookies: [], origins: [] },
  });
  const phone = await closing.newPage();
  await phone.goto(`/home/${token}`);
  await expect(phone.getByRole("dialog", { name: "Choose your language" })).toBeVisible();
  await phone.keyboard.press("Escape");
  await expect(phone.getByRole("dialog")).toHaveCount(0);
  await expect
    .poll(async () => (await closing.cookies()).find(({ name }) => name === "home_language")?.value)
    .toBe("en");
  await phone.reload();
  await expect(phone.getByRole("heading", { name: "Hello Ravi" })).toBeVisible();
  await phone.getByRole("link", { name: /^Settings/ }).click();
  await expect(phone.getByRole("region", { name: "Language" })).toBeVisible();
  await expect(phone.getByRole("dialog")).toHaveCount(0);
  await closing.close();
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
  // Seen on the main page, without opening the menu.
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

test("the owner chooses how long a notice stays", async ({ page }) => {
  const owner = await factory.createUser();
  const hostel = await factory.createHostel(owner.id);
  await signIn(page, owner.email, TEST_PASSWORD);
  await page.goto("/notices");
  const main = inMain(page);
  const stay = main.getByLabel(/^How long should it stay/);
  const lastDays = async () =>
    (
      await admin
        .from("hostel_notices")
        .select("show_until")
        .eq("hostel_id", hostel.id)
        .order("created_at")
    ).data!.map((row) => row.show_until);

  // A menu stays; news goes after a week unless they say otherwise.
  await expect(stay).toHaveValue("always");
  await main.getByLabel(/^What is it/).selectOption("notice");
  await expect(stay).toHaveValue("7");
  await main.getByLabel(/^Title/).fill("Water cut");
  await main.getByLabel(/^Message/).fill("No water from 2 to 4");
  await stay.selectOption({ label: "3 days" });
  await main.getByRole("button", { name: "Post to residents" }).click();
  await expect(main.getByText("Posted. Residents see it")).toBeVisible();
  expect(await lastDays()).toEqual([daysFromToday(3)]);
  await expect(main.getByText(/Showing until/)).toBeVisible();

  await main.getByLabel(/^Title/).fill("Lift repair");
  await main.getByLabel(/^Message/).fill("Use the stairs");
  await stay.selectOption({ label: "Choose the last day" });
  await main.getByRole("button", { name: "Post to residents" }).click();
  await expect(main.getByText("Choose the last day", { exact: true }).last()).toBeVisible();
  await expect(stay).toHaveValue("date");
  await main.getByLabel(/^Last day to show it/).fill(daysFromToday(12));
  await expectAccessible(page);
  await main.getByRole("button", { name: "Post to residents" }).click();
  await expect(main.getByText("Posted. Residents see it")).toBeVisible();
  expect(await lastDays()).toEqual([daysFromToday(3), daysFromToday(12)]);
});

test("a dead personal link shows nothing", async ({ page }) => {
  await page.goto(`/home/${"0".repeat(48)}`);
  await expect(page.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
});

test("notices, food, rent and the rules are in that order, and nothing asks for consent", async ({
  browser,
}) => {
  const owner = await factory.createUser();
  const hostel = await factory.createHostel(owner.id);
  const fees = feeFixtures(admin, () => owner);
  const residentId = await fees.resident(hostel.id, { full_name: "Uma Nair" });
  await fees.stay(hostel.id, residentId, await fees.bed(hostel.id), monthStart(-1));
  const { data: token } = await owner.client.rpc("resident_link", { p_resident_id: residentId });
  const post = async (title: string, body: string) => {
    const { error } = await owner.client
      .from("hostel_notices")
      .insert({ hostel_id: hostel.id, kind: "notice", title, body });
    expect(error).toBeNull();
  };

  const context = await browser.newContext({ locale: "en-IN" });
  const resident = await context.newPage();
  await resident.goto(`/home/${token}`);
  const board = resident.getByRole("region", { name: "Notices" });
  const rent = resident.getByRole("link", { name: /^Rent/ });
  await expect(rent).toBeVisible();
  await expect(board).toHaveCount(0);
  await expect(resident.getByRole("link", { name: /^Notices/ })).toHaveCount(0);
  await expect(resident.getByRole("region", { name: "Your personal data" })).toHaveCount(0);
  await expect(resident.getByRole("button", { name: /agree|consent/i })).toHaveCount(0);

  await post("Lift repair", "The lift is closed on Sunday");
  await resident.reload();
  await expect(board.getByText("The lift is closed on Sunday")).toBeVisible();
  await expect(board.getByRole("link", { name: /^See all/ })).toHaveCount(0);

  // The newest in full, and the way to the others.
  await post("Water cut", "No water from 2 to 4 today");
  await resident.reload();
  await expect(board.getByText("No water from 2 to 4 today")).toBeVisible();
  await expect(board.getByText("The lift is closed on Sunday")).toHaveCount(0);
  const top = async (part: typeof rent) => (await part.boundingBox())!.y;
  expect(await top(board)).toBeLessThan(await top(rent));

  // The food is next, above the rent, and the house rules come last.
  const { error: ruled } = await owner.client.from("hostel_notices").insert({
    hostel_id: hostel.id,
    kind: "rules",
    title: "Quiet hours",
    body: "Quiet after 11 pm",
    pinned: true,
  });
  expect(ruled).toBeNull();
  await resident.reload();
  const food = resident.getByRole("link", { name: /^Food menu/ });
  const rules = resident.getByRole("region", { name: "House rules" });
  await expect(rules.getByText("Quiet after 11 pm")).toBeVisible();
  await expect(board.getByText("Quiet after 11 pm")).toHaveCount(0);
  expect(await top(board)).toBeLessThan(await top(food));
  expect(await top(food)).toBeLessThan(await top(rent));
  expect(await top(resident.getByRole("link", { name: /^Settings/ }))).toBeLessThan(
    await top(rules),
  );
  await expectAccessible(resident);
  await board.getByRole("link", { name: "See all 2 notices" }).click();
  await expect(resident.getByRole("heading", { level: 1, name: "Notices" })).toBeVisible();
  await expect(resident.getByText("The lift is closed on Sunday")).toBeVisible();
  await expect(resident.getByText("No water from 2 to 4 today")).toBeVisible();
  await expectAccessible(resident);

  // The owner can keep an older one at the top.
  const { error: pinFailed } = await owner.client
    .from("hostel_notices")
    .update({ pinned: true })
    .eq("hostel_id", hostel.id)
    .eq("title", "Lift repair");
  expect(pinFailed).toBeNull();
  await resident.goto(`/home/${token}`);
  await expect(board.getByText("The lift is closed on Sunday")).toBeVisible();

  const { error } = await owner.client
    .from("hostel_notices")
    .update({ removed_at: new Date().toISOString() })
    .eq("hostel_id", hostel.id);
  expect(error).toBeNull();
  await resident.goto(`/home/${token}`);
  await expect(rent).toBeVisible();
  await expect(board).toHaveCount(0);

  // The notice itself can still be read, from Settings.
  await resident.getByRole("link", { name: /^Settings/ }).click();
  await expect(
    resident.getByRole("link", { name: "Privacy notice for residents (in English)" }),
  ).toBeVisible();
  await expectAccessible(resident);
  await context.close();
});
