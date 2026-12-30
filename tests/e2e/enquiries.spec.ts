import { expect, test } from "@playwright/test";

import { randomMobile } from "../support/residents";
import { createUserFactory, TEST_PASSWORD } from "../support/supabase";
import { inMain, signIn } from "./helpers";

/** From a visitor at the gate to a registered resident. */
const factory = createUserFactory();
test.afterAll(factory.cleanup);

test("someone asking about a bed is called back and registered", async ({ page }) => {
  test.setTimeout(90_000);
  const owner = await factory.createUser({ fullName: "Enquiry Owner" });
  const hostel = await factory.createHostel(owner.id, { name: "Enquiry PG" });
  const phone = randomMobile();
  await owner.client.from("visitors").insert({
    hostel_id: hostel.id,
    full_name: "Kiran Asker",
    phone,
    purpose: "enquiry",
  });
  await signIn(page, owner.email, TEST_PASSWORD);
  const main = inMain(page);

  await page.goto("/visitors");
  await main.getByRole("link", { name: "Add Kiran Asker to enquiries" }).click();
  await expect(main.getByLabel(/^Name/)).toHaveValue("Kiran Asker");
  await main.getByLabel(/^Room they want/).selectOption("double");
  await main.getByRole("button", { name: "Add to the list" }).click();
  await expect(main.getByText("Kiran Asker is on the list.")).toBeVisible();
  await expect(main.getByText("Double sharing")).toBeVisible();

  // Tomorrow's call is not today's job; an overdue one is.
  await page.goto("/dashboard");
  await expect(main.getByRole("heading", { name: "Needs you today" })).toBeVisible();
  await expect(main.getByText("person to call about a bed")).toHaveCount(0);
  const { data } = await factory.admin
    .from("enquiries")
    .update({ follow_up_on: "2026-01-01" })
    .eq("hostel_id", hostel.id)
    .select("id")
    .single();
  await page.reload();
  await main.getByRole("link", { name: /person to call about a bed/ }).click();
  await expect(main.getByText(/^Call was due on/)).toBeVisible();

  await main.getByText("After the call").click();
  await main.getByRole("button", { name: "Save the day" }).click();
  await expect(main.getByText(/^Call on/)).toBeVisible();
  await main.getByRole("button", { name: "Not coming: Kiran Asker" }).click();
  await expect(main.getByText("Nobody to call")).toBeVisible();
  await main.getByRole("link", { name: "Closed" }).click();
  await main.getByRole("button", { name: "Put back on the list: Kiran Asker" }).click();
  await expect(main.getByText("No closed enquiries")).toBeVisible();

  await page.goto("/enquiries");
  await main.getByText("After the call").click();
  await main.getByRole("link", { name: "Register as resident" }).click();
  await page.waitForURL(`**/residents/new?enquiry=${data!.id}`);
  await expect(main.getByLabel(/^Full name/)).toHaveValue("Kiran Asker");
  await expect(main.getByLabel(/^Mobile number/)).toHaveValue(phone);
});
