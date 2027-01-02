import { randomBytes } from "node:crypto";

import { expect, test, type BrowserContext } from "@playwright/test";

import { feeFixtures, monthStart } from "../support/fees";
import { createUserFactory, TEST_PASSWORD } from "../support/supabase";
import { expectAccessible, signIn } from "./helpers";

const { admin, ...factory } = createUserFactory();
test.afterAll(() => factory.cleanup());

/**
 * Test browsers cannot reach a push service, so the browser's part is stood
 * in for. The switch, the server and the database are the real ones. Nothing
 * here causes a notification to be sent.
 */
async function pretendPhone(context: BrowserContext) {
  await context.grantPermissions(["notifications"]);
  await context.addInitScript(
    (endpoint) => {
      const subscription = {
        endpoint,
        toJSON: () => ({ endpoint, keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) } }),
        unsubscribe: async () => {
          localStorage.removeItem("subscribed");
          return true;
        },
      };
      PushManager.prototype.subscribe = async () => {
        localStorage.setItem("subscribed", "1");
        return subscription as unknown as PushSubscription;
      };
      PushManager.prototype.getSubscription = async () =>
        localStorage.getItem("subscribed") ? (subscription as unknown as PushSubscription) : null;
      Notification.requestPermission = async () => "granted";
      Object.defineProperty(Notification, "permission", { get: () => "granted" });
    },
    `https://fcm.googleapis.com/fcm/send/e2e-${randomBytes(8).toString("hex")}`,
  );
}

test("a resident and the owner turn phone notifications on and off", async ({ browser }) => {
  const owner = await factory.createUser({ fullName: "Bell Owner" });
  const hostel = await factory.createHostel(owner.id, { name: "Bell PG" });
  const fees = feeFixtures(admin, () => owner);
  const residentId = await fees.resident(hostel.id, { full_name: "Neha Jain" });
  await fees.stay(hostel.id, residentId, await fees.bed(hostel.id), monthStart(-1));
  const { data: token } = await owner.client.rpc("resident_link", { p_resident_id: residentId });
  const reached = async () =>
    (await admin.rpc("push_residents", { p_hostel_id: hostel.id })).data!.length;

  const context = await browser.newContext({ locale: "en-IN" });
  await pretendPhone(context);
  const page = await context.newPage();
  await page.goto(`/home/${token}`);
  await page.getByRole("button", { name: "Turn on notifications" }).click();
  await expect(page.getByText("Notifications are on for this phone.")).toBeVisible();
  await expectAccessible(page);
  expect(await reached()).toBe(1);

  // It is remembered, and follows the language of the page.
  await page.reload();
  await expect(page.getByRole("button", { name: "Turn off notifications" })).toBeVisible();
  await page.goto(`/home/${token}?view=settings`);
  await page.getByRole("button", { name: "हिन्दी" }).click();
  await expect(page.getByRole("button", { name: "हिन्दी" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect
    .poll(
      async () => (await admin.rpc("push_residents", { p_hostel_id: hostel.id })).data![0].language,
    )
    .toBe("hi");
  await page.goto(`/home/${token}`);
  await page.getByRole("button", { name: "सूचनाएँ बंद करें" }).click();
  await expect(page.getByRole("button", { name: "सूचनाएँ चालू करें" })).toBeVisible();
  expect(await reached()).toBe(0);

  // Kept on the Home Screen, the page opens itself, not the hostel's sign-in.
  const manifestUrl = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await page.request.get(manifestUrl!)).json();
  expect(manifest.start_url).toBe(`/home/${token}`);
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
  await context.close();

  const office = await browser.newContext();
  await pretendPhone(office);
  const desk = await office.newPage();
  await signIn(desk, owner.email, TEST_PASSWORD);
  await desk.goto("/inbox");
  await desk.getByRole("button", { name: "Turn on notifications" }).click();
  await expect(desk.getByText("Notifications are on for this phone.")).toBeVisible();
  await expectAccessible(desk);
  const members = async () =>
    (await admin.rpc("push_members", { p_hostel_id: hostel.id, p_owner_only: true })).data!.length;
  expect(await members()).toBe(1);

  // A tap opens the hostel it is about, for an owner who has several.
  const second = await factory.createHostel(owner.id, { name: "Second Bell PG" });
  await desk.goto(`/open?hostel=${second.id}&to=/inbox`);
  await expect(desk).toHaveURL(/\/inbox$/);
  await expect(desk.getByText("Messages from residents of Second Bell PG.")).toBeVisible();
  await desk.goto(`/open?hostel=${hostel.id}&to=https://example.com`);
  await expect(desk).toHaveURL(/\/dashboard$/);
  await expect(desk.getByRole("heading", { level: 1, name: "Bell PG", exact: true })).toBeVisible();
  await office.close();
});
