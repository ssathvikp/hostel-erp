import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { connectToDatabase } from "../support/db";
import { daysFromToday, feeFixtures, monthStart } from "../support/fees";
import { anonClient, createUserFactory, type Client, type TestUser } from "../support/supabase";

/**
 * The resident's own page: who can post notices, whose link opens what, and
 * complaints and questions that stay with the person who raised them.
 */
const PERMISSION_DENIED = "42501";

const { admin, createUser, createHostel, cleanup } = createUserFactory();
const sql = connectToDatabase();
let owner: TestUser;
let staff: TestUser;
let stranger: TestUser;
let hostelId: string;
let otherHostelId: string;
const fees = feeFixtures(admin, () => owner);

afterAll(async () => {
  await cleanup();
  await sql.end();
});

beforeAll(async () => {
  owner = await createUser({ fullName: "Home Owner" });
  stranger = await createUser();
  hostelId = (await createHostel(owner.id, { name: "Home Test PG" })).id;
  otherHostelId = (await createHostel(stranger.id)).id;
  staff = await createUser({
    fullName: "Home Warden",
    profile: { role: "staff", hostel_id: hostelId },
  });
});

interface Home {
  resident_name: string;
  room_number: string;
  bed_label: string;
  reporting: boolean;
  notices: { title: string }[];
  complaints: { id: string; status: string }[];
  queries: { question: string; answer: string | null }[];
}

async function home(token: string): Promise<Home | null> {
  const { data, error } = await admin.rpc("resident_home", { p_token: token });
  expect(error).toBeNull();
  return data as unknown as Home | null;
}

async function residentWithLink(name = "Kiran Rao") {
  const residentId = await fees.resident(hostelId, { full_name: name });
  const allocationId = await fees.stay(
    hostelId,
    residentId,
    await fees.bed(hostelId),
    monthStart(-1),
  );
  const { data, error } = await staff.client.rpc("resident_link", { p_resident_id: residentId });
  expect(error).toBeNull();
  return { residentId, allocationId, token: data as string };
}

async function plumbing() {
  const { data } = await admin
    .from("complaint_categories")
    .select("id")
    .eq("hostel_id", hostelId)
    .eq("name", "Plumbing")
    .single();
  return data!.id;
}

const post = (client: Client, row: Record<string, unknown> = {}) =>
  client.from("hostel_notices").insert({
    hostel_id: hostelId,
    kind: "menu",
    title: "Food menu",
    body: "Monday: idli",
    ...row,
  });

describe("notice board", () => {
  it("is written by the owner, read by staff, and closed to other hostels", async () => {
    expect((await post(owner.client)).error).toBeNull();
    expect((await post(staff.client)).error?.code).toBe(PERMISSION_DENIED);
    expect((await post(stranger.client)).error?.code).toBe(PERMISSION_DENIED);
    expect((await post(owner.client, { body: null })).error?.code).toBe("23514");

    const read = (client: Client) =>
      client.from("hostel_notices").select("id").eq("hostel_id", hostelId);
    expect((await read(staff.client)).data).toHaveLength(1);
    expect((await read(stranger.client)).data).toEqual([]);
    expect((await anonClient().from("hostel_notices").select("id")).error).not.toBeNull();
  });

  it("keeps files inside the owner's own hostel", async () => {
    const pdf = new Blob(["%PDF-1.4"], { type: "application/pdf" });
    const files = (client: Client) => client.storage.from("hostel-notices");
    const path = `${hostelId}/menu.pdf`;
    expect((await files(owner.client).upload(path, pdf)).error).toBeNull();
    expect((await files(owner.client).upload(`${otherHostelId}/x.pdf`, pdf)).error).not.toBeNull();
    expect((await files(staff.client).upload(`${hostelId}/s.pdf`, pdf)).error).not.toBeNull();
    expect((await files(staff.client).download(path)).error).toBeNull();
    expect((await files(stranger.client).download(path)).error).not.toBeNull();
    await files(owner.client).remove([path]);
  });

  it("shows residents live notices only, pinned first", async () => {
    await post(owner.client, { title: "Pinned rules", kind: "rules", pinned: true });
    await post(owner.client, { title: "Over", show_until: daysFromToday(-1) });
    await post(owner.client, { title: "Last day", show_until: daysFromToday(0) });
    await post(owner.client, { title: "Removed" });
    await owner.client
      .from("hostel_notices")
      .update({ removed_at: new Date().toISOString() })
      .eq("title", "Removed");
    await post(stranger.client, { hostel_id: otherHostelId, title: "Another hostel" });

    const { token } = await residentWithLink();
    const titles = (await home(token))!.notices.map((notice) => notice.title);
    expect(titles[0]).toBe("Pinned rules");
    expect(titles).toContain("Last day");
    for (const hidden of ["Over", "Removed", "Another hostel"]) {
      expect(titles).not.toContain(hidden);
    }
  });
});

describe("personal links", () => {
  it("opens the resident's own room, and only through the server", async () => {
    const { residentId, token } = await residentWithLink("Meera Iyer");
    const { data: bed } = await admin
      .from("resident_directory")
      .select("room_number, bed_label")
      .eq("id", residentId)
      .single();
    expect(await home(token)).toMatchObject({ resident_name: "Meera", ...bed });
    expect(await home("0".repeat(48))).toBeNull();
    for (const client of [owner.client, anonClient()]) {
      expect((await client.rpc("resident_home", { p_token: token })).error).not.toBeNull();
    }
  });

  it("is made and read only by the resident's hostel", async () => {
    const { residentId, token } = await residentWithLink();
    const again = await owner.client.rpc("resident_link", { p_resident_id: residentId });
    expect(again.data).toBe(token);
    const denied = await stranger.client.rpc("resident_link", { p_resident_id: residentId });
    expect(denied.error?.code).toBe(PERMISSION_DENIED);
    expect((await stranger.client.from("resident_links").select("token")).data).toEqual([]);
  });

  it("stops when it is replaced and when the resident leaves", async () => {
    const { residentId, allocationId, token } = await residentWithLink();
    const { data: fresh } = await staff.client.rpc("resident_link", {
      p_resident_id: residentId,
      p_regenerate: true,
    });
    expect(await home(token)).toBeNull();
    expect(await home(fresh as string)).not.toBeNull();

    const { error } = await staff.client.rpc("vacate_allocation", {
      p_allocation_id: allocationId,
      p_move_out_date: daysFromToday(0),
      p_reason: "moved_out",
      p_mark_vacated: true,
    });
    expect(error).toBeNull();
    expect(await home(fresh as string)).toBeNull();
  });
});

describe("complaints from the page", () => {
  it("belong to the resident and their room, and only they can confirm the fix", async () => {
    const mine = await residentWithLink("Asha Nair");
    const theirs = await residentWithLink();
    const { data, error } = await admin.rpc("resident_home_complain", {
      p_token: mine.token,
      p_category_id: await plumbing(),
      p_description: "The tap has been leaking since morning",
    });
    expect(error).toBeNull();
    const { id } = data as { id: string };
    const { data: row } = await admin
      .from("complaints")
      .select("resident_id, source, via_link, raised_by_name")
      .eq("id", id)
      .single();
    expect(row).toEqual({
      resident_id: mine.residentId,
      source: "resident",
      via_link: true,
      raised_by_name: "Asha Nair (resident)",
    });
    expect((await home(theirs.token))!.complaints).toEqual([]);

    await staff.client.rpc("set_complaint_status", { p_complaint_id: id, p_status: "resolved" });
    // They follow it on the page, so no SMS waits to be sent.
    const texts = await sql`
      select 1 from public.sms_outbox where dedupe_key like ${`complaint_update:${id}:%`}`;
    expect(texts).toHaveLength(0);

    const answer = (token: string) =>
      admin.rpc("resident_home_respond", {
        p_token: token,
        p_complaint_id: id,
        p_fixed: true,
        p_rating: 5,
        p_comment: "",
      });
    expect((await answer(theirs.token)).error?.hint).toBe("resident_status");
    expect((await answer(mine.token)).error).toBeNull();
    expect((await home(mine.token))!.complaints[0]).toMatchObject({ id, status: "closed" });
  });

  it("are limited to 5 a day, even when sent at once", async () => {
    const { token } = await residentWithLink();
    const category = await plumbing();
    const results = await Promise.all(
      Array.from({ length: 7 }, (_, i) =>
        admin.rpc("resident_home_complain", {
          p_token: token,
          p_category_id: category,
          p_description: `Problem number ${i + 1}`,
        }),
      ),
    );
    expect(results.filter((r) => !r.error)).toHaveLength(5);
    expect(results.filter((r) => r.error?.hint === "resident_complaint_limit")).toHaveLength(2);
  });
});

describe("questions", () => {
  it("are answered by the hostel and seen only by who asked", async () => {
    const { token } = await residentWithLink();
    const other = await residentWithLink();
    const asked = await admin.rpc("resident_home_ask", {
      p_token: token,
      p_question: "Can I change rooms next month?",
    });
    expect(asked.error).toBeNull();
    const id = asked.data as string;

    const answer = (client: Client) =>
      client
        .from("resident_queries")
        .update({ answer: "Yes, from the 1st" })
        .eq("id", id)
        .select("answered_by_name");
    expect((await answer(stranger.client)).data).toEqual([]);
    expect((await answer(staff.client)).data).toEqual([{ answered_by_name: "Home Warden" }]);
    const rewrite = await staff.client
      .from("resident_queries")
      .update({ question: "Something else" })
      .eq("id", id);
    expect(rewrite.error?.code).toBe(PERMISSION_DENIED);

    expect((await home(token))!.queries).toMatchObject([{ answer: "Yes, from the 1st" }]);
    expect((await home(other.token))!.queries).toEqual([]);
  });

  it("are refused while the owner has reporting turned off", async () => {
    const { token } = await residentWithLink();
    const reporting = (on: boolean) =>
      owner.client.from("hostels").update({ resident_complaints_enabled: on }).eq("id", hostelId);
    await reporting(false);
    try {
      const { error } = await admin.rpc("resident_home_ask", {
        p_token: token,
        p_question: "Is anyone there?",
      });
      expect(error?.hint).toBe("resident_reporting_off");
      expect(await home(token)).toMatchObject({ reporting: false });
    } finally {
      await reporting(true);
    }
  });
});

it("erasing a resident removes their link and questions", async () => {
  const { residentId, allocationId, token } = await residentWithLink();
  await admin.rpc("resident_home_ask", { p_token: token, p_question: "Something personal" });
  const vacated = await owner.client.rpc("vacate_allocation", {
    p_allocation_id: allocationId,
    p_move_out_date: daysFromToday(0),
    p_reason: "moved_out",
    p_mark_vacated: true,
  });
  expect(vacated.error).toBeNull();
  const { error } = await owner.client.rpc("erase_resident", {
    p_resident_id: residentId,
    p_reason: "Asked to be forgotten",
  });
  expect(error).toBeNull();
  for (const table of ["resident_links", "resident_queries"] as const) {
    const { data } = await admin.from(table).select("id").eq("resident_id", residentId);
    expect(data).toEqual([]);
  }
});
