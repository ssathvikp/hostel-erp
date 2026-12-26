import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { feeFixtures, monthStart } from "../support/fees";
import { createUserFactory, TEST_PASSWORD } from "../support/supabase";
import { inMain, signIn } from "./helpers";

/** Messages sent by hand. WhatsApp itself is never loaded: only its links are checked. */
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

test("a reminder goes out one by one, and a notice to everyone", async ({ page, context }) => {
  test.setTimeout(120_000);
  await context.route(/wa\.me|whatsapp/, (route) => route.abort());
  const owner = await factory.createUser({ fullName: "Message Owner" });
  const hostel = await factory.createHostel(owner.id, { name: "Lotus PG" });
  const fees = feeFixtures(admin, () => owner);
  await fees.setRate(hostel.id, "single", 800000, monthStart(-3));
  const people = [
    { full_name: "Arun Kumar", phone: "9811111111" },
    { full_name: "Meera Iyer", phone: "9822222222" },
  ];
  for (const person of people) {
    const id = await fees.resident(hostel.id, person);
    await fees.stay(hostel.id, id, await fees.bed(hostel.id), monthStart(-1));
  }
  await fees.generate(hostel.id, monthStart(-1));
  // Owes nothing: moved in this month.
  const paid = await fees.resident(hostel.id, { full_name: "Paid Up" });
  await fees.stay(hostel.id, paid, await fees.bed(hostel.id), monthStart(0));

  await signIn(page, owner.email, TEST_PASSWORD);
  await page.goto("/messages");
  const main = inMain(page);
  await expect(main.getByText("3 people")).toBeVisible();
  await main.getByRole("button", { name: "Fee reminder" }).click();
  await expect(main.getByText("2 people")).toBeVisible();
  await expect(main.getByText(/^Hello Arun, ₹8,000 is due/)).toBeVisible();
  await expectAccessible(page);

  // A field it cannot fill in is named, and nothing typed is lost.
  await main.getByLabel(/^Message/).fill("Hello {nmae}");
  await main.getByRole("button", { name: "Next: how to send it" }).click();
  await expect(main.getByText(/\{nmae\} is not something we can fill in/)).toBeVisible();
  await expect(main.getByLabel(/^Who/)).toHaveValue("owing");
  await main.getByLabel(/^Message/).fill("Hello {name}, {amount} is due.\n{link}");
  await main.getByRole("button", { name: "Next: how to send it" }).click();

  await page.waitForURL(/\/messages\/[0-9a-f-]{36}$/);
  await expect(
    main.getByText("This message is personal, so it cannot go to a group"),
  ).toBeVisible();
  await expect(main.getByRole("link", { name: "Share to WhatsApp group" })).toHaveCount(0);
  await expect(main.getByText("0 of 2")).toBeVisible();
  await expectAccessible(page);

  const open = main.getByRole("link", { name: "Open WhatsApp", exact: true });
  const url = new URL((await open.getAttribute("href"))!);
  expect(url.origin + url.pathname).toBe("https://wa.me/919811111111");
  expect(url.searchParams.get("text")).toMatch(
    /^Hello Arun, ₹8,000 is due\.\nhttp:\/\/localhost:\d+\/home\/[0-9a-f]{48}$/,
  );
  const popup = page.waitForEvent("popup");
  const saved = page.waitForResponse((response) => response.request().method() === "POST");
  await open.click();
  // The tap opened Arun's chat, not the next person's.
  const request = await popup;
  await request.close();
  await saved;
  await expect(main.getByText("1 of 2")).toBeVisible();
  await expect(open).toHaveAttribute("href", /919822222222/);

  await page.reload();
  await expect(main.getByText("1 of 2")).toBeVisible();
  await expect(main.getByText("✓ Opened by Message Owner")).toBeVisible();
  await main.getByRole("button", { name: "Skip Meera Iyer" }).click();
  await expect(main.getByText("That is everyone.")).toBeVisible();

  // The same text for everyone can go to a group and the notice board.
  await page.goto("/messages");
  await main.getByRole("button", { name: "Water or power cut" }).click();
  await main.getByRole("button", { name: "Next: how to send it" }).click();
  await expect(main.getByRole("link", { name: "Share to WhatsApp group" })).toHaveAttribute(
    "href",
    /^https:\/\/wa\.me\/\?text=Lotus%20PG%3A%20there%20will%20be%20no%20water/,
  );
  await main.getByRole("link", { name: "Post on the notice board" }).click();
  await expect(main.getByLabel(/^Message/)).toHaveValue(/^Lotus PG: there will be no water/);
  await main.getByRole("button", { name: "Post to residents" }).click();
  await expect(main.getByText("Posted. Residents see it")).toBeVisible();
});
