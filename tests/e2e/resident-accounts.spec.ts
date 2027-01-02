import { randomBytes } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { feeFixtures, monthStart } from "../support/fees";
import { createUserFactory, TEST_PASSWORD } from "../support/supabase";
import { expectAccessible, inMain, signIn } from "./helpers";

/**
 * The office makes a username; the resident chooses a password nobody else
 * sees, signs out and in, forgets it, and gets a new link.
 */
const factory = createUserFactory();
const { admin } = factory;
test.afterAll(() => factory.cleanup());

const newPassword = () => `Tea-${randomBytes(6).toString("hex")}`;

async function enter(page: Page, username: string, password: string) {
  await page.getByLabel(/^Username/).fill(username);
  await page.getByLabel(/^Password/).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

/** The set-up link on the office's screen, as a path. */
async function setupPath(office: Page, button: string) {
  await office.getByRole("button", { name: button }).click();
  await expect(inMain(office).getByText("Set-up link ready.")).toBeVisible();
  const link = inMain(office).getByText(/\/resident\/setup\/[0-9a-f]{48}$/);
  return new URL((await link.innerText()).trim()).pathname;
}

test("a resident gets a username, chooses a password and signs in", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const owner = await factory.createUser({ fullName: "Key Owner" });
  const hostel = await factory.createHostel(owner.id, { name: "Keys PG" });
  const fees = feeFixtures(admin, () => owner);
  // A name of its own, so that no other test's username is in the way.
  const surname = `T${randomBytes(4).toString("hex")}`;
  const residentId = await fees.resident(hostel.id, { full_name: `Arjun ${surname}` });
  await fees.stay(hostel.id, residentId, await fees.bed(hostel.id), monthStart(-1));
  const username = `arjun-${surname.toLowerCase()}-x1-a`;

  await signIn(page, owner.email, TEST_PASSWORD);
  await page.goto(`/residents/${residentId}`);
  const first = await setupPath(page, "Create username");
  await expect(inMain(page).getByText(username, { exact: true })).toBeVisible();
  await expect(inMain(page).getByText("Not set yet. They have a set-up link.")).toBeVisible();
  const whatsapp = inMain(page)
    .getByRole("region", { name: "Username and password" })
    .getByRole("link", { name: "Send on WhatsApp" });
  expect(decodeURIComponent((await whatsapp.getAttribute("href"))!)).toContain(username);
  await expectAccessible(page);

  // The resident, on a phone of their own.
  const context = await browser.newContext({ locale: "en-IN" });
  const phone = await context.newPage();
  await phone.goto(first);
  await expect(phone.getByLabel(/^Your username/)).toHaveValue(username);
  await expectAccessible(phone);
  await phone.getByLabel(/^Choose a password/).fill(username);
  await phone.getByRole("button", { name: "Save password and open my page" }).click();
  await expect(phone.getByText(/^That is too easy to guess/)).toBeVisible();
  const password = newPassword();
  await phone.getByLabel("Show password").check();
  await phone.getByLabel(/^Choose a password/).fill(password);
  await expect(phone.getByLabel(/^Choose a password/)).toHaveAttribute("type", "text");
  await phone.getByRole("button", { name: "Save password and open my page" }).click();
  await expect(phone.getByRole("heading", { name: "Hello Arjun" })).toBeVisible();
  await expectAccessible(phone);

  // A cookie no script can read, and an address that is useless without it.
  const cookie = (await context.cookies()).find(({ name }) => name === "resident_session")!;
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax" });
  const address = new URL(phone.url()).pathname;
  expect(address).toMatch(/^\/home\/[0-9a-f]{48}$/);
  const other = await browser.newContext({ locale: "en-IN" });
  const stranger = await other.newPage();
  for (const path of [address, `${address}/receipts`, "/home/me"]) {
    await stranger.goto(path);
    await expect(stranger).toHaveURL(/\/resident$/);
  }
  await stranger.goto(first);
  await expect(stranger.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
  await expectAccessible(stranger);

  // The page does what it does from the private link.
  await phone.getByRole("link", { name: /^Messages/ }).click();
  await phone.getByLabel(/^Your message/).fill("Is the lift working?");
  await phone.getByRole("button", { name: "Send message" }).click();
  await expect(phone.getByText("Sent. The reply will appear here.")).toBeVisible();
  await phone.goto("/home/me?view=rent");
  await expect(phone).toHaveURL(new RegExp(`${address}\\?view=rent$`));
  await phone.goto("/resident");
  await expect(phone).toHaveURL(new RegExp(`${address}$`));

  await phone.getByRole("button", { name: "Sign out" }).click();
  await expect(phone).toHaveURL(/\/resident$/);
  await expectAccessible(phone);
  await phone.goto(address);
  await expect(phone.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
  await phone.getByRole("link", { name: "Sign in with your username" }).click();

  await enter(phone, username, "not my password");
  await expect(phone.getByText(/^That username and password do not match/)).toBeVisible();
  await expectAccessible(phone);
  await enter(phone, username.toUpperCase(), password);
  await expect(phone.getByRole("heading", { name: "Hello Arjun" })).toBeVisible();

  // Changing it asks for the present one.
  await phone.getByRole("link", { name: /^Username and password/ }).click();
  await expect(phone.getByText(username, { exact: true })).toBeVisible();
  const second = newPassword();
  await phone.getByLabel(/^New password/).fill(second);
  await phone.getByRole("button", { name: "Save password" }).click();
  await expect(phone.getByText("That is not your present password.")).toBeVisible();
  await expectAccessible(phone);
  await phone.getByLabel(/^Present password/).fill(password);
  await phone.getByLabel(/^New password/).fill(second);
  await phone.getByRole("button", { name: "Save password" }).click();
  await expect(phone.getByText("Password changed. Other phones were signed out.")).toBeVisible();

  // Forgotten: the office sends a new link, which ends the old password.
  await page.reload();
  await expect(inMain(page).getByText("Never")).toHaveCount(0);
  const again = await setupPath(page, "New set-up link");
  const third = newPassword();
  await stranger.goto(again);
  await stranger.getByLabel(/^Choose a password/).fill(third);
  await stranger.getByRole("button", { name: "Save password and open my page" }).click();
  await expect(stranger.getByRole("heading", { name: "Hello Arjun" })).toBeVisible();
  await phone.goto("/resident");
  await enter(phone, username, second);
  await expect(phone.getByText(/^That username and password do not match/)).toBeVisible();
  await enter(phone, username, third);
  await expect(phone.getByRole("heading", { name: "Hello Arjun" })).toBeVisible();

  // Turned off, every phone stops.
  await page.getByRole("button", { name: "Turn off sign-in" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Turn off" }).click();
  await expect(inMain(page).getByText("Sign-in is off.")).toBeVisible();
  for (const tab of [phone, stranger]) {
    await tab.reload();
    await expect(tab.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
  }
  await page.getByRole("button", { name: "Turn on sign-in" }).click();
  await expect(inMain(page).getByText("Sign-in is on again.")).toBeVisible();
  await context.close();
  await other.close();
});

test("the private link still works, and can set the password", async ({ browser }) => {
  test.setTimeout(120_000);
  const owner = await factory.createUser();
  const hostel = await factory.createHostel(owner.id);
  const fees = feeFixtures(admin, () => owner);
  const residentId = await fees.resident(hostel.id, { full_name: "Lata Bose" });
  await fees.stay(hostel.id, residentId, await fees.bed(hostel.id), monthStart(-1));
  const { data: token } = await owner.client.rpc("resident_link", { p_resident_id: residentId });
  const context = await browser.newContext({ locale: "en-IN" });
  const phone = await context.newPage();

  // No account yet: nothing about one, and no sign out.
  await phone.goto(`/home/${token}`);
  await expect(phone.getByRole("heading", { name: "Hello Lata" })).toBeVisible();
  await expect(phone.getByRole("link", { name: /^Username and password/ })).toHaveCount(0);
  await expect(phone.getByRole("button", { name: "Sign out" })).toHaveCount(0);

  await owner.client.rpc("create_resident_account", {
    p_resident_id: residentId,
    p_name: `t${randomBytes(4).toString("hex")}`,
  });
  const { data } = await owner.client.rpc("resident_account", { p_resident_id: residentId });
  const { username } = data as { username: string };
  await phone.reload();
  await phone.getByRole("link", { name: /^Username and password/ }).click();
  const password = newPassword();
  await phone.getByLabel(/^New password/).fill(password);
  await phone.getByRole("button", { name: "Save password" }).click();
  await expect(phone.getByText("Password saved. Sign in with it from any phone.")).toBeVisible();
  await expectAccessible(phone);

  // From the hostel's own sign-in page, in Hindi.
  await phone.goto("/login");
  await phone.getByRole("link", { name: "Resident sign-in" }).click();
  await expect(phone).toHaveURL(/\/resident$/);
  await phone.getByRole("button", { name: "हिन्दी" }).click();
  await expect(phone.getByRole("heading", { name: "रेज़िडेंट साइन-इन" })).toBeVisible();
  await phone.getByLabel(/^यूज़रनेम/).fill(username);
  await phone.getByRole("textbox", { name: "पासवर्ड" }).fill(password);
  await phone.getByRole("button", { name: "साइन इन करें" }).click();
  await expect(phone.getByRole("heading", { name: "नमस्ते Lata" })).toBeVisible();
  await expect(phone.getByRole("button", { name: "साइन आउट करें" })).toBeVisible();

  // Kept on the Home Screen, it opens the sign-in page, which leads here.
  const manifestUrl = await phone.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await phone.request.get(manifestUrl!)).json();
  expect(manifest.start_url).toBe("/resident");
  await context.close();
});
