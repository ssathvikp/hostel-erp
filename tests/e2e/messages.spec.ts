import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { daysFromToday, feeFixtures, monthStart } from "../support/fees";
import { createUserFactory, TEST_PASSWORD } from "../support/supabase";
import { inMain, signIn } from "./helpers";

/** Messages to many residents. WhatsApp itself is never loaded: only its links are checked. */
const factory = createUserFactory();
const { admin } = factory;

test.afterAll(async () => {
  await factory.cleanup();
});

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

test("a pending fee message reaches those who still owe, once", async ({ page, context }) => {
  test.setTimeout(150_000);
  await context.route(/wa\.me|whatsapp/, (route) => route.abort());
  const owner = await factory.createUser({ fullName: "Message Owner" });
  const hostel = await factory.createHostel(owner.id, { name: "Lotus PG" });
  const fees = feeFixtures(admin, () => owner);
  await fees.setRate(hostel.id, "single", 800000, monthStart(-3));
  const ids: string[] = [];
  for (const person of [
    { full_name: "Arun Kumar", phone: "9811111111" },
    { full_name: "Meera Iyer", phone: "9822222222" },
    { full_name: "Ravi Shah", phone: "9833333333" },
  ]) {
    const id = await fees.resident(hostel.id, person);
    await fees.stay(hostel.id, id, await fees.bed(hostel.id), monthStart(-1));
    ids.push(id);
  }
  await fees.generate(hostel.id, monthStart(-1));
  // Owes nothing: no bill yet.
  const free = await fees.resident(hostel.id, { full_name: "Free Now" });
  await fees.stay(hostel.id, free, await fees.bed(hostel.id), monthStart(0));
  const { data: token } = await owner.client.rpc("resident_link", { p_resident_id: ids[0] });

  await signIn(page, owner.email, TEST_PASSWORD);
  await page.goto("/messages");
  const main = inMain(page);
  await expect(main.getByRole("link", { name: /Send fee reminder.*Nobody now/ })).toBeVisible();
  await expectAccessible(page);
  await main.getByRole("link", { name: /Send pending fee message.*3 people/ }).click();
  await expect(main.getByText("3 people chosen")).toBeVisible();
  await expect(main.getByText(/^Hello Arun, ₹8,000 of your fee at Lotus PG/)).toBeVisible();
  await expect(main.getByText("Free Now")).toHaveCount(0);
  await expectAccessible(page);

  // A field it cannot fill in is named, and nothing typed is lost.
  await main.getByLabel(/^Message/).fill("Hello {nmae}");
  await main.getByRole("button", { name: "Next: check and send" }).click();
  await expect(main.getByText(/\{nmae\} is not something we can fill in/)).toBeVisible();
  await main.getByLabel(/^Message/).fill("Hello {name}, {amount} is pending.");
  await main.getByRole("button", { name: "Next: check and send" }).click();
  await expect(main.getByRole("heading", { name: "Send this to 3 people?" })).toBeVisible();
  await expect(main.getByText("2 people have not been given a link")).toBeVisible();
  await expectAccessible(page);

  // Meera pays while the owner is looking at the list.
  const invoice = await fees.invoiceFor(ids[1], monthStart(-1));
  const paid = await owner.client.rpc("record_payment", {
    p_invoice_id: invoice!.id,
    p_amount: 800000,
    p_paid_at: daysFromToday(0),
    p_mode: "cash",
  });
  expect(paid.error).toBeNull();
  // Development only writes SMS to a log, and says so.
  await expect(main.getByText(/Test mode: written to the test log, not sent/)).toBeVisible();
  await main.getByRole("checkbox", { name: /Also send an SMS/ }).check();
  await main.getByRole("button", { name: "Send now" }).dblclick();
  await page.waitForURL(/\/messages\/[0-9a-f-]{36}$/);
  const arun = main.getByRole("listitem").filter({ hasText: "Arun Kumar" });
  const ravi = main.getByRole("listitem").filter({ hasText: "Ravi Shah" });
  const meera = main.getByRole("listitem").filter({ hasText: "Meera Iyer" });
  await expect(arun).toContainText("On their page");
  await expect(arun).toContainText("SMS written to the test log, not sent", { timeout: 30_000 });
  await expect(main.getByText("SMS sent")).toHaveCount(0);
  await expect(main.getByText(/no SMS left the app/)).toBeVisible();
  await expect(meera).toContainText("Not sent: has paid");
  await expect(meera.getByRole("link")).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Share to WhatsApp group" })).toHaveCount(0);
  await expectAccessible(page);
  const kept = await admin.from("resident_messages").select("id").eq("hostel_id", hostel.id);
  expect(kept.data).toHaveLength(1);

  // The app sends it. WhatsApp is not offered; who cannot see it yet is said.
  await expect(main.getByRole("link", { name: /WhatsApp/ })).toHaveCount(0);
  await expect(ravi).toContainText("On their page, no link given yet");
  await expect(main.getByText(/1 person cannot see it yet/)).toBeVisible();

  // Nobody is reminded twice in a day by accident.
  await page.goto("/messages?send=fee_pending");
  await expect(main.getByText("2 people already got a fee message today")).toBeVisible();
  await expect(main.getByText("0 people chosen")).toBeVisible();
  await main.getByRole("button", { name: "Next: check and send" }).click();
  await expect(main.getByText("Choose at least one person")).toBeVisible();

  // A link to their page can only go by WhatsApp, one by one.
  await page.goto("/messages");
  await main.getByRole("button", { name: "Send everyone their page link" }).click();
  await main.getByRole("button", { name: "Next: check and send" }).click();
  await main.getByRole("button", { name: "Save and open WhatsApp list" }).click();
  await page.waitForURL(/\/messages\/[0-9a-f-]{36}$/);
  const open = main.getByRole("link", { name: "Open WhatsApp", exact: true });
  const url = new URL((await open.getAttribute("href"))!);
  expect(url.origin + url.pathname).toMatch(/^https:\/\/wa\.me\/91\d{10}$/);
  expect(url.searchParams.get("text")).toMatch(/http:\/\/localhost:\d+\/home\/[0-9a-f]{48}/);
  const popup = page.waitForEvent("popup");
  const saved = page.waitForResponse((response) => response.request().method() === "POST");
  await open.click();
  await (await popup).close();
  await saved;
  await page.reload();
  await expect(main.getByText("✓ Opened in WhatsApp by Message Owner")).toBeVisible();

  // The inbox is for conversations: a message to many is not one.
  await page.goto("/inbox?show=all");
  await expect(main.getByText("No messages yet")).toBeVisible();

  await page.goto(`/home/${token}?view=messages`);
  await expect(page.getByText("Hello Arun, ₹8,000 is pending.")).toBeVisible();
});

test("one message goes to chosen residents, and a notice to everyone", async ({ page }) => {
  test.setTimeout(120_000);
  const owner = await factory.createUser();
  const hostel = await factory.createHostel(owner.id, { name: "Lily PG" });
  const fees = feeFixtures(admin, () => owner);
  for (const full_name of ["Kiran Das", "Lata Sen"]) {
    const id = await fees.resident(hostel.id, { full_name });
    await fees.stay(hostel.id, id, await fees.bed(hostel.id), monthStart(0));
  }
  await signIn(page, owner.email, TEST_PASSWORD);
  await page.goto("/messages");
  const main = inMain(page);
  await main.getByLabel(/^Message/).fill("Please come to the office.");
  await main.getByLabel(/^Who/).selectOption("chosen");
  await expect(main.getByText("0 people chosen")).toBeVisible();
  await main.getByRole("checkbox", { name: /Lata Sen/ }).check();
  await main.getByRole("button", { name: "Next: check and send" }).click();
  await expect(main.getByRole("heading", { name: "Send this to 1 person?" })).toBeVisible();
  await expect(main.getByText("Kiran Das")).toHaveCount(0);
  await main.getByRole("button", { name: "Send now" }).click();
  await page.waitForURL(/\/messages\/[0-9a-f-]{36}$/);
  await expect(main.getByRole("heading", { name: "Please come to the office." })).toBeVisible();
  await expect(main.getByText("On their page, no link given yet")).toBeVisible();
  await expect(main.getByText("Kiran Das")).toHaveCount(0);

  // The same words again so soon need a second yes.
  await page.goto("/messages");
  await main.getByLabel(/^Message/).fill("Please come to the office.");
  await main.getByRole("button", { name: "Next: check and send" }).click();
  await main.getByRole("button", { name: "Send now" }).click();
  await expect(main.getByText("You sent this same message a few minutes ago.")).toBeVisible();
  await main.getByRole("button", { name: "Send it again" }).click();
  await page.waitForURL(/\/messages\/[0-9a-f-]{36}$/);

  // The same text for everyone can go to a group and the notice board.
  await page.goto("/messages");
  await main.getByRole("button", { name: "Water or power cut" }).click();
  await main.getByRole("button", { name: "Next: check and send" }).click();
  await main.getByRole("button", { name: "Send now" }).click();
  await expect(main.getByRole("link", { name: "Share to WhatsApp group" })).toHaveAttribute(
    "href",
    /^https:\/\/wa\.me\/\?text=Lily%20PG%3A%20there%20will%20be%20no%20water/,
  );
  await main.getByRole("link", { name: "Post on the notice board" }).click();
  await expect(main.getByLabel(/^Message/)).toHaveValue(/^Lily PG: there will be no water/);
  await main.getByRole("button", { name: "Post to residents" }).click();
  await expect(main.getByText("Posted. Residents see it")).toBeVisible();
});
