import { expect, test, type Page } from "@playwright/test";

import { todayIst } from "@/lib/validation";

import { feeFixtures, monthStart } from "../support/fees";
import { randomMobile, residentRow } from "../support/residents";
import { createUserFactory, TEST_PASSWORD } from "../support/supabase";
import { inMain, signIn } from "./helpers";

/** Resident management in a real browser (EP-05). */
const factory = createUserFactory();
const uploaded: string[] = [];

test.afterAll(async () => {
  if (uploaded.length > 0) await factory.admin.storage.from("id-proofs").remove(uploaded);
  await factory.cleanup();
});

async function ownerWithHostel(name: string) {
  const owner = await factory.createUser();
  const hostel = await factory.createHostel(owner.id, { name });
  return { owner, hostel };
}

async function fillRegistration(page: Page, person: { name: string; phone: string; dob?: string }) {
  await page.getByLabel(/^Full name/).fill(person.name);
  await page.getByLabel(/^Gender/).selectOption("female");
  await page.getByLabel(/^Date of birth/).fill(person.dob ?? "2003-04-12");
  await page.getByLabel(/^Mobile number/).fill(person.phone);
  await page.getByLabel(/^Permanent address/).fill("4-1-22 Gandhi Nagar, Guntur");
}

test("an owner registers a resident with server-side validation", async ({ page }) => {
  const { owner } = await ownerWithHostel("Register PG");
  await signIn(page, owner.email, TEST_PASSWORD);

  await page.goto("/residents");
  await expect(inMain(page).getByText("No residents yet")).toBeVisible();
  await inMain(page).getByRole("link", { name: "Register the first resident" }).click();

  const phone = randomMobile();
  // Too young: rejected on the server, values kept.
  await fillRegistration(page, { name: "Lakshmi Prasanna", phone, dob: "2020-01-01" });
  await page.getByRole("button", { name: "Register resident" }).click();
  await expect(inMain(page).getByText(/Resident must be between 15 and 80/)).toBeVisible();
  await expect(page.getByLabel(/^Full name/)).toHaveValue("Lakshmi Prasanna");
  await expect(page.getByLabel(/^Mobile number/)).toHaveValue(phone);
  await expect(page.getByLabel(/ID proof/)).toHaveCount(0);

  await page.getByLabel(/^Date of birth/).fill("2003-04-12");
  await page.getByRole("button", { name: "Register resident" }).click();

  await expect(page).toHaveURL(/\/residents\/[0-9a-f-]+\?registered=1$/);
  await expect(inMain(page).getByRole("heading", { name: "Lakshmi Prasanna" })).toBeVisible();
  await expect(inMain(page).getByText("Resident registered.")).toBeVisible();
  await expect(inMain(page).getByLabel("Fee status")).toHaveText("No bill yet");
  await expect(inMain(page).getByText("Not allocated to a bed.")).toBeVisible();
  for (const removed of ["KYC", "Privacy consent", "Credit and deposit", "Open complaints"]) {
    await expect(inMain(page).getByRole("heading", { name: removed })).toHaveCount(0);
  }
  await expect(inMain(page).getByRole("heading", { name: "Activity log" })).toHaveCount(0);
  await expect(inMain(page).getByRole("heading", { name: "Allocation history" })).toBeVisible();
});

test("a duplicate resident is refused and the existing record is offered", async ({ page }) => {
  const { owner } = await ownerWithHostel("Duplicate PG");
  await signIn(page, owner.email, TEST_PASSWORD);

  const phone = randomMobile();
  await page.goto("/residents/new");
  await fillRegistration(page, { name: "Ravi Kumar", phone });
  await page.getByRole("button", { name: "Register resident" }).click();
  await expect(page).toHaveURL(/registered=1$/);
  const firstUrl = page.url().replace(/\?.*$/, "");

  // Same phone.
  await page.goto("/residents/new");
  await fillRegistration(page, { name: "R. Kumar", phone });
  await page.getByRole("button", { name: "Register resident" }).click();
  await expect(inMain(page).getByText("This phone number belongs to")).toBeVisible();
  await expect(page).toHaveURL(/\/residents\/new$/);

  await inMain(page).getByRole("link", { name: "Open the existing resident" }).click();
  await expect(page).toHaveURL(firstUrl);
});

test("residents are found by name and phone, even after leaving, and edited", async ({ page }) => {
  const { owner, hostel } = await ownerWithHostel("Search PG");
  const meena = residentRow(hostel.id, { full_name: "Meena Kumari" });
  const suresh = residentRow(hostel.id, { full_name: "Suresh Babu" });
  const gone = residentRow(hostel.id, { full_name: "Vacated Person" });
  const { data } = await factory.admin
    .from("residents")
    .insert([meena, suresh, gone])
    .select("id, full_name");
  // Residents are always registered active; move this one through the lifecycle.
  const goneId = data!.find((row) => row.full_name === "Vacated Person")!.id;
  await factory.admin.from("residents").update({ status: "notice" }).eq("id", goneId);
  await factory.admin.from("residents").update({ status: "vacated" }).eq("id", goneId);
  const meenaId = data!.find((row) => row.full_name === "Meena Kumari")!.id;
  await signIn(page, owner.email, TEST_PASSWORD);

  await page.goto("/residents");
  await expect(inMain(page).getByText("2 residents found")).toBeVisible();

  await page.getByLabel("Search", { exact: true }).fill("meena");
  await page.getByLabel("Search", { exact: true }).press("Enter");
  await expect(page).toHaveURL(/q=meena/);
  await expect(inMain(page).getByText("1 resident found")).toBeVisible();

  await page.getByLabel("Search", { exact: true }).fill(suresh.phone!.slice(-5));
  await page.getByLabel("Search", { exact: true }).press("Enter");
  await expect(inMain(page).getByRole("link", { name: "Suresh Babu" })).toBeVisible();

  // Someone who has left is off the list, and a search still finds them.
  await page.goto("/residents");
  await expect(inMain(page).getByText("2 residents found")).toBeVisible();
  await expect(inMain(page).getByLabel("Status")).toHaveCount(0);
  await page.goto("/residents?q=vacated");
  await expect(inMain(page).getByRole("link", { name: "Vacated Person" })).toBeVisible();
  await expect(inMain(page).getByText("Left", { exact: true })).toBeVisible();

  await page.goto(`/residents/${meenaId}`);
  await inMain(page).getByRole("link", { name: "Edit details" }).click();
  await page.getByLabel(/^Guardian name/).fill("Kumari Devi");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(inMain(page).getByText("Resident details saved.")).toBeVisible();
  await expect(inMain(page).getByText("Kumari Devi")).toBeVisible();
});

test("someone without a bed is marked as left, then brought back", async ({ page }) => {
  const { owner, hostel } = await ownerWithHostel("Lifecycle PG");
  const { data } = await factory.admin
    .from("residents")
    .insert(residentRow(hostel.id, { full_name: "Anil Varma" }))
    .select("id")
    .single();
  await signIn(page, owner.email, TEST_PASSWORD);
  await page.goto(`/residents/${data!.id}`);

  await expect(inMain(page).getByRole("heading", { name: "Status" })).toHaveCount(0);
  await page.getByRole("button", { name: "They have left" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Yes, they have left" }).click();
  await expect(inMain(page).getByText("Anil Varma has left.")).toBeVisible();
  await expect(inMain(page).getByText("Left", { exact: true })).toBeVisible();
  await expect(inMain(page).getByRole("button", { name: /^Allocate/ })).toHaveCount(0);

  await inMain(page).getByRole("button", { name: "Bring back" }).click();
  await expect(inMain(page).getByText("Anil Varma is back.")).toBeVisible();
  await expect(inMain(page).getByText("Left", { exact: true })).toHaveCount(0);
});

test("fee status shows on the profile and the list; money held after moving out is not lost", async ({
  page,
}) => {
  const { owner, hostel } = await ownerWithHostel("Status PG");
  const fees = feeFixtures(factory.admin, () => owner);
  const [paid, waiting, partial, due] = [
    await fees.billedResident(hostel.id),
    await fees.billedResident(hostel.id),
    await fees.billedResident(hostel.id),
    await fees.billedResident(hostel.id),
  ];
  await fees.generate(hostel.id, monthStart(-1));
  const pay = async (residentId: string, half: boolean, month = monthStart(-1)) => {
    const invoice = (await fees.invoiceFor(residentId, month))!;
    const { error } = await owner.client.from("payments").insert({
      hostel_id: hostel.id,
      invoice_id: invoice.id,
      amount: half ? 100000 : invoice.amount,
      paid_at: todayIst(),
      mode: "cash",
    });
    expect(error).toBeNull();
  };
  await pay(paid, false);
  await pay(waiting, false);
  await pay(partial, true);
  // This month is billed, except for the one whose bill was a mistake.
  await fees.generate(hostel.id, monthStart(0));
  await pay(paid, false, monthStart(0));
  const mistake = (await fees.invoiceFor(waiting, monthStart(0)))!;
  const { error: voidError } = await owner.client
    .from("invoices")
    .update({ status: "void", void_reason: "Wrong rent" })
    .eq("id", mistake.id);
  expect(voidError).toBeNull();
  // Someone who left while the hostel still held their deposit.
  const { data: gone } = await factory.admin
    .from("residents")
    .insert(residentRow(hostel.id, { full_name: "Deposit Person" }))
    .select("id")
    .single();
  const { error: depositError } = await owner.client.rpc("record_deposit", {
    p_resident_id: gone!.id,
    p_amount: 500000,
    p_paid_at: todayIst(),
    p_mode: "cash",
    p_reference: "",
  });
  expect(depositError).toBeNull();
  await signIn(page, owner.email, TEST_PASSWORD);

  for (const [id, label] of [
    [paid, "Paid"],
    [waiting, "No bill yet"],
    [partial, "Partial"],
    [due, "Fees Due"],
  ] as const) {
    await page.goto("/residents");
    const row = inMain(page)
      .getByRole("row")
      .filter({ has: page.locator(`a[href="/residents/${id}"]`) });
    await expect(row.getByText(label, { exact: true })).toBeVisible();
    await page.goto(`/residents/${id}`);
    await expect(
      inMain(page).getByLabel("Fee status").getByText(label, { exact: true }),
    ).toBeVisible();
    await expect(inMain(page).getByText(/still holds/)).toHaveCount(0);
  }

  // What they paid before still shows.
  await page.goto(`/residents/${waiting}`);
  await expect(inMain(page).getByLabel("Fee status")).toContainText(
    /₹0 pending.*₹[1-9][\d,]* paid/,
  );

  await page.goto(`/residents/${gone!.id}`);
  await expect(inMain(page).getByText(/still holds/)).toHaveCount(0);
  await page.getByRole("button", { name: "They have left" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Yes, they have left" }).click();
  await expect(inMain(page).getByText("The hostel still holds ₹5,000")).toBeVisible();
  await inMain(page).getByRole("link", { name: "Settle it" }).click();
  await expect(page).toHaveURL(new RegExp(`/residents/${gone!.id}/settlement$`));
  await expect(inMain(page).getByRole("heading", { name: "Settle", exact: true })).toBeVisible();
});

test("an ID proof copy stored earlier still opens through a signed URL", async ({ page }) => {
  const { owner, hostel } = await ownerWithHostel("Stored Copy PG");
  const { data } = await factory.admin
    .from("residents")
    .insert(residentRow(hostel.id, { full_name: "Stored Copy" }))
    .select("id")
    .single();
  const path = `${hostel.id}/${data!.id}/copy.pdf`;
  const { error } = await factory.admin.storage
    .from("id-proofs")
    .upload(path, Buffer.from("%PDF-1.4\n% masked copy\n"), { contentType: "application/pdf" });
  expect(error).toBeNull();
  uploaded.push(path);
  await factory.admin.from("residents").update({ id_proof_path: path }).eq("id", data!.id);
  await signIn(page, owner.email, TEST_PASSWORD);

  const response = await page.request.get(`/residents/${data!.id}/id-proof`);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("application/pdf");
  expect(response.url()).toContain("token=");
});

test("staff register residents; another hostel cannot open them", async ({ page }) => {
  const { hostel } = await ownerWithHostel("Front Desk PG");
  const staff = await factory.createUser({ profile: { role: "staff", hostel_id: hostel.id } });
  const { owner: stranger } = await ownerWithHostel("Stranger PG");

  await signIn(page, staff.email, TEST_PASSWORD);
  await page.goto("/residents/new");
  await fillRegistration(page, {
    name: "Staff Registered",
    phone: randomMobile(),
  });
  await page.getByRole("button", { name: "Register resident" }).click();
  await expect(page).toHaveURL(/registered=1$/);
  const residentPath = new URL(page.url()).pathname;

  await page.context().clearCookies();
  await signIn(page, stranger.email, TEST_PASSWORD);
  const response = await page.goto(residentPath);
  expect(response?.status()).toBe(404);
  const proof = await page.request.get(`${residentPath}/id-proof`);
  expect(proof.status()).toBe(404);
});
