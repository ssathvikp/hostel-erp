import { createHash, randomBytes, randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { choosePin, enterPin, sendFromHome } from "@/features/conversations/home-actions";
import { tellLeaving, tellStaying } from "@/features/leaving/home-actions";
import {
  notificationsAreOn,
  turnOffNotifications,
  turnOnNotifications,
} from "@/features/push/actions";
import { changePassword } from "@/features/resident-accounts/home-actions";
import { respondToFix } from "@/features/resident-complaints/actions";
import {
  giveConsent,
  raiseFromHome,
  skipMeal,
  withdrawConsent,
} from "@/features/resident-home/actions";
import { claimPayment } from "@/features/upi/resident-actions";

import { connectToDatabase } from "../support/db";
import { daysFromToday, feeFixtures, monthStart } from "../support/fees";
import { createUserFactory, type TestUser } from "../support/supabase";

/**
 * The real server actions, called with the address of a signed-in resident
 * copied from their phone. Without the cookie nothing may reach the database.
 */
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: () => undefined,
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", () => ({ after: () => undefined }));

const { admin, createUser, createHostel, cleanup } = createUserFactory();
const sql = connectToDatabase();
const fees = feeFixtures(admin, () => owner);
let owner: TestUser;
let hostelId: string;
let residentId: string;
let session: string;
let key: string;
let link: string;
let complaintId: string;
let categoryId: string;
const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
const password = `Tea-${randomBytes(6).toString("hex")}`;
/** A real 1×1 PNG: uploads are checked by their contents. */
const PHOTO = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

beforeAll(async () => {
  owner = await createUser();
  hostelId = (await createHostel(owner.id)).id;
  residentId = await fees.resident(hostelId);
  await fees.stay(hostelId, residentId, await fees.bed(hostelId), monthStart(-1));
  const { data: setup } = await owner.client.rpc("create_resident_account", {
    p_resident_id: residentId,
    p_name: `t${randomBytes(4).toString("hex")}`,
  });
  session = (await admin.rpc("resident_finish_setup", { p_setup: setup!, p_password: password }))
    .data!;
  key = createHash("sha256").update(`page:${session}`).digest("hex").slice(0, 48);
  link = (await owner.client.rpc("resident_link", { p_resident_id: residentId })).data!;
  const { data: category } = await admin
    .from("complaint_categories")
    .select("id")
    .eq("hostel_id", hostelId)
    .limit(1)
    .single();
  categoryId = category!.id;
  const { data: raised, error } = await admin.rpc("resident_home_complain", {
    p_token: link,
    p_category_id: categoryId,
    p_description: "The fan does not turn",
  });
  if (error) throw error;
  complaintId = (raised as { id: string }).id;
  await admin.rpc("resident_home_consent", { p_token: link, p_version: "v1" });
});
beforeEach(() => jar.clear());
afterAll(async () => {
  await cleanup();
  await sql.end();
});

const form = (fields: Record<string, string | Blob>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const idle = { id: "initial", status: "idle" as const, fieldErrors: {} };
const subscription = { endpoint, keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) } };

/** Every action that takes the resident's token, filled in well enough to work. */
const ACTIONS: [string, (token: string) => Promise<unknown>][] = [
  [
    "raiseFromHome",
    (token) =>
      raiseFromHome(
        idle,
        form({ token, category_id: categoryId, description: "Forged complaint" }),
      ),
  ],
  [
    "skipMeal",
    (token) => skipMeal(idle, form({ token, day: daysFromToday(2), meal: "lunch", skip: "true" })),
  ],
  ["giveConsent", (token) => giveConsent(idle, form({ token }))],
  ["withdrawConsent", (token) => withdrawConsent(idle, form({ token }))],
  [
    "changePassword",
    (token) =>
      changePassword(idle, form({ token, current: password, password: "Forged pass word" })),
  ],
  ["tellLeaving", (token) => tellLeaving(idle, form({ token, leave_on: daysFromToday(20) }))],
  ["tellStaying", (token) => tellStaying(idle, form({ token }))],
  [
    "sendFromHome",
    (token) => sendFromHome(idle, form({ token, audience: "office", body: "Forged message" })),
  ],
  ["choosePin", (token) => choosePin(idle, form({ token, pin: "7391" }))],
  ["enterPin", (token) => enterPin(idle, form({ token, pin: "1111" }))],
  [
    "respondToFix",
    (token) =>
      respondToFix(idle, form({ token, via: "home", complaint_id: complaintId, fixed: "yes" })),
  ],
  [
    "claimPayment",
    (token) =>
      claimPayment(
        idle,
        form({
          token,
          amount: "500",
          paid_on: daysFromToday(0),
          proof: new File([PHOTO], "proof.png", { type: "image/png" }),
        }),
      ),
  ],
  ["turnOnNotifications", (token) => turnOnNotifications(token, subscription)],
  ["notificationsAreOn", (token) => notificationsAreOn(token, endpoint)],
  ["turnOffNotifications", (token) => turnOffNotifications(token, endpoint)],
];

/** Everything those actions could change for this resident. */
async function everything() {
  const [row] = await sql`
    select (select jsonb_agg(to_jsonb(c)) from public.complaints c where c.resident_id = ${residentId}) as complaints,
           (select jsonb_agg(to_jsonb(c)) from public.resident_consents c where c.resident_id = ${residentId}) as consents,
           (select count(*)::int from public.meal_attendance m where m.resident_id = ${residentId}) as meals,
           (select count(*)::int from public.leaving_notices l where l.resident_id = ${residentId}) as leaving,
           (select count(*)::int from public.resident_threads t where t.resident_id = ${residentId}) as threads,
           (select count(*)::int from public.upi_claims u where u.resident_id = ${residentId}) as claims,
           (select to_jsonb(p) from private.resident_pins p where p.resident_id = ${residentId}) as pin,
           (select password_hash from private.resident_accounts a where a.resident_id = ${residentId}) as password,
           (select count(*)::int from private.push_subscriptions s where s.endpoint = ${endpoint}) as phones`;
  return row;
}

describe("a signed-in resident's address, copied to another phone", () => {
  it.each(ACTIONS)("%s sends nothing and leads to the sign-in page", async (_name, act) => {
    const before = await everything();
    await expect(act(key)).rejects.toThrow("redirect /resident");
    // Someone else's sign-in does not open it either.
    jar.set("resident_session", randomBytes(32).toString("hex"));
    await expect(act(key)).rejects.toThrow("redirect /resident");
    expect(await everything()).toEqual(before);
  });
});

it("still works from their own phone, and from the private link", async () => {
  jar.set("resident_session", session);
  const consents = async () =>
    (await everything()).consents.filter(
      (row: { withdrawn_at: string | null }) => !row.withdrawn_at,
    ).length;
  expect(await withdrawConsent(idle, form({ token: key }))).toMatchObject({ status: "success" });
  expect(await consents()).toBe(0);
  expect(await turnOnNotifications(key, subscription)).toBe(true);
  expect(await notificationsAreOn(key, endpoint)).toBe(true);
  expect(
    await sendFromHome(idle, form({ token: key, audience: "office", body: "Really me" })),
  ).toMatchObject({ status: "success" });
  jar.clear();
  expect(await giveConsent(idle, form({ token: link }))).toMatchObject({ status: "success" });
  expect(await consents()).toBe(1);
  expect(await choosePin(idle, form({ token: link, pin: "7391" }))).toMatchObject({
    status: "success",
  });
});
