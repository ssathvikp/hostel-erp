import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { connectToDatabase } from "../support/db";
import { daysFromToday, feeFixtures, monthStart } from "../support/fees";
import { anonClient, createUserFactory, type Client, type TestUser } from "../support/supabase";

/**
 * Conversations between residents and the hostel. The rule that matters most:
 * what a resident writes to the owner alone cannot be read, counted or opened
 * by staff, by another resident or by another hostel, in any way.
 */
const PIN = "7391";
const BUCKET = "message-photos";

const { admin, createUser, createHostel, cleanup } = createUserFactory();
const sql = connectToDatabase();
let owner: TestUser;
let staff: TestUser;
let stranger: TestUser;
let hostelId: string;
const fees = feeFixtures(admin, () => owner);

beforeAll(async () => {
  owner = await createUser({ fullName: "Inbox Owner" });
  stranger = await createUser();
  hostelId = (await createHostel(owner.id, { name: "Inbox PG" })).id;
  await createHostel(stranger.id);
  staff = await createUser({
    fullName: "Inbox Warden",
    profile: { role: "staff", hostel_id: hostelId },
  });
});

afterAll(async () => {
  await cleanup();
  await sql.end();
});

async function resident(name = "Kiran Rao") {
  const residentId = await fees.resident(hostelId, { full_name: name });
  const allocationId = await fees.stay(
    hostelId,
    residentId,
    await fees.bed(hostelId),
    monthStart(-1),
  );
  const { data } = await staff.client.rpc("resident_link", { p_resident_id: residentId });
  return { residentId, allocationId, token: data as string };
}

const setPin = (token: string, pin = PIN) =>
  admin.rpc("resident_home_set_pin", { p_token: token, p_pin: pin });
const enterPin = async (token: string, pin: string) =>
  (await admin.rpc("resident_home_enter_pin", { p_token: token, p_pin: pin })).data as {
    status: string;
    session?: string;
  };
const send = (token: string, audience: string, body: string, session = "") =>
  admin.rpc("resident_home_send", {
    p_token: token,
    p_audience: audience,
    p_session: session,
    p_body: body,
  });
const read = (token: string, audience: string, session = "") =>
  admin.rpc("resident_home_thread", {
    p_token: token,
    p_audience: audience,
    p_session: session,
  });
const threads = (client: Client, residentId: string) =>
  client.from("resident_threads").select("*", { count: "exact" }).eq("resident_id", residentId);
const reply = (client: Client, residentId: string, audience: string, body = "Noted") =>
  client.rpc("message_resident", {
    p_resident_id: residentId,
    p_audience: audience,
    p_body: body,
  });

/** A resident with a PIN and one private message. */
async function privateThread() {
  const person = await resident();
  const session = (await setPin(person.token)).data!;
  const sent = await send(person.token, "owner", "The warden is rude to me", session);
  expect(sent.error).toBeNull();
  const ids = sent.data as { thread_id: string; message_id: string };
  return { ...person, session, threadId: ids.thread_id, messageId: ids.message_id };
}

describe("the office conversation", () => {
  it("goes back and forth, and is waiting only while the resident wrote last", async () => {
    const { residentId, token } = await resident();
    await send(token, "office", "Can I change rooms?");
    const { data: before } = await threads(staff.client, residentId);
    expect(before).toMatchObject([{ audience: "office", waiting: true, hostel_unread: true }]);

    await staff.client.rpc("mark_thread_read", { p_thread_id: before![0].id });
    expect((await threads(staff.client, residentId)).data).toMatchObject([
      { waiting: true, hostel_unread: false },
    ]);

    expect((await reply(staff.client, residentId, "office", "Yes, from the 1st")).error).toBeNull();
    expect((await threads(owner.client, residentId)).data).toMatchObject([{ waiting: false }]);
    const home = async () =>
      (await admin.rpc("resident_home", { p_token: token })).data as { office_unread: boolean };
    expect((await home()).office_unread).toBe(true);
    expect((await read(token, "office")).data).toMatchObject([
      { sender: "resident", sender_name: null, body: "Can I change rooms?" },
      { sender: "hostel", sender_name: "Inbox Warden", body: "Yes, from the 1st" },
    ]);
    expect((await home()).office_unread).toBe(false);

    // Still one conversation, open again; staff can finish it without a reply.
    await send(token, "office", "Thank you");
    const { data: again } = await threads(staff.client, residentId);
    expect(again).toMatchObject([{ id: before![0].id, waiting: true }]);
    await staff.client.rpc("finish_thread", { p_thread_id: again![0].id });
    expect((await threads(staff.client, residentId)).data).toMatchObject([{ waiting: false }]);
  });

  it("is closed to other hostels, other residents and visitors", async () => {
    const { residentId, token } = await resident();
    const other = await resident();
    await send(token, "office", "Is the geyser fixed?");
    expect((await threads(stranger.client, residentId)).data).toEqual([]);
    expect((await reply(stranger.client, residentId, "office")).error?.hint).toBe("thread_missing");
    expect((await read(other.token, "office")).data).toEqual([]);
    const anon = anonClient();
    expect((await anon.from("resident_thread_messages").select("id")).error).not.toBeNull();
    for (const client of [anon, staff.client]) {
      const direct = await client.rpc("resident_home_thread", {
        p_token: token,
        p_audience: "office",
        p_session: "",
      });
      expect(direct.error?.code).toBe("42501");
    }
  });

  it("cannot be written to directly, past the functions", async () => {
    const { residentId, token } = await resident();
    const { data } = await send(token, "office", "Hello there");
    const { thread_id } = data as { thread_id: string };
    const forged = await staff.client.from("resident_thread_messages").insert({
      hostel_id: hostelId,
      thread_id,
      sender: "resident",
      body: "I never wrote this",
    });
    expect(forged.error?.code).toBe("42501");
    const changed = await staff.client
      .from("resident_threads")
      .update({ audience: "owner" })
      .eq("resident_id", residentId);
    expect(changed.error?.code).toBe("42501");
  });

  it("follows the reporting switch and stops at 20 messages a day", async () => {
    const { token } = await resident();
    const reporting = (on: boolean) =>
      owner.client.from("hostels").update({ resident_complaints_enabled: on }).eq("id", hostelId);
    await reporting(false);
    try {
      expect((await send(token, "office", "Anyone?")).error?.hint).toBe("resident_reporting_off");
      // The owner can still be reached.
      const session = (await setPin(token)).data!;
      expect((await send(token, "owner", "Anyone?", session)).error).toBeNull();
    } finally {
      await reporting(true);
    }
    for (let i = 0; i < 19; i++) expect((await send(token, "office", `${i}`)).error).toBeNull();
    expect((await send(token, "office", "One more")).error?.hint).toBe("message_limit");
    expect((await send(token, "office", "   ")).error?.hint).toBe("message_limit");
  });
});

describe("messages only the owner reads", () => {
  it("cannot be read, counted, answered or finished by staff", async () => {
    const { residentId, threadId } = await privateThread();
    expect((await threads(owner.client, residentId)).data).toMatchObject([
      { audience: "owner", waiting: true },
    ]);

    const seen = await threads(staff.client, residentId);
    expect(seen.data).toEqual([]);
    expect(seen.count).toBe(0);
    const { data: messages, count } = await staff.client
      .from("resident_thread_messages")
      .select("*", { count: "exact" })
      .eq("thread_id", threadId);
    expect(messages).toEqual([]);
    expect(count).toBe(0);
    for (const call of [
      reply(staff.client, residentId, "owner"),
      staff.client.rpc("mark_thread_read", { p_thread_id: threadId }),
      staff.client.rpc("finish_thread", { p_thread_id: threadId }),
      // The same answer as for one that does not exist.
      staff.client.rpc("finish_thread", { p_thread_id: crypto.randomUUID() }),
    ]) {
      expect((await call).error?.hint).toBe("thread_missing");
    }
  });

  it("cannot be written by the owner until the resident has a PIN", async () => {
    const { residentId, token } = await resident();
    const pinSet = async (client: Client) =>
      (await client.rpc("resident_pin_is_set", { p_resident_id: residentId })).data;
    expect(await pinSet(owner.client)).toBe(false);
    expect((await reply(owner.client, residentId, "owner")).error?.hint).toBe("pin_unset");
    expect((await reply(owner.client, residentId, "office")).error).toBeNull();
    await setPin(token);
    expect(await pinSet(owner.client)).toBe(true);
    // Staff and other hostels are not told.
    for (const client of [staff.client, stranger.client]) expect(await pinSet(client)).toBe(false);
    expect((await reply(owner.client, residentId, "owner")).error).toBeNull();
    // After a reset too.
    await owner.client.rpc("reset_resident_pin", { p_resident_id: residentId });
    expect((await reply(owner.client, residentId, "owner")).error?.hint).toBe("pin_unset");
  });

  it("are not hinted at on the page the link opens", async () => {
    const { residentId, token } = await privateThread();
    await reply(owner.client, residentId, "owner", "I will speak to them");
    const { data } = await admin.rpc("resident_home", { p_token: token });
    expect(data).toMatchObject({ office_unread: false, pin_set: true });
    expect(JSON.stringify(data)).not.toContain("speak to them");
  });

  it("need the PIN as well as the link, which staff can see", async () => {
    const { token, session } = await privateThread();
    const other = await privateThread();
    for (const wrong of ["", "0".repeat(48), other.session]) {
      expect((await read(token, "owner", wrong)).error?.hint).toBe("pin_needed");
      expect((await send(token, "owner", "As someone else", wrong)).error?.hint).toBe("pin_needed");
    }
    expect((await read(token, "owner", session)).data).toHaveLength(1);
    // Opening them on a second phone leaves the first one open.
    const second = (await enterPin(token, PIN)).session!;
    for (const phone of [session, second]) {
      expect((await read(token, "owner", phone)).data).toHaveLength(1);
    }
    // A second PIN cannot be set over the first.
    expect((await setPin(token, "8052")).error?.hint).toBe("pin_exists");
    await sql`update private.resident_pin_sessions set expires_at = now() - interval '1 second'`;
    expect((await read(token, "owner", session)).error?.hint).toBe("pin_needed");
  });

  it("lock after five wrong tries, and for good after ten", async () => {
    const { residentId, token } = await privateThread();
    for (let i = 0; i < 4; i++) expect(await enterPin(token, "0000")).toEqual({ status: "wrong" });
    expect(await enterPin(token, "0000")).toEqual({ status: "locked" });
    // Even the right one waits.
    expect(await enterPin(token, PIN)).toEqual({ status: "locked" });
    const anHourPasses = () =>
      sql`update private.resident_pins set locked_until = null where resident_id = ${residentId}`;
    await anHourPasses();
    for (let i = 0; i < 4; i++) expect(await enterPin(token, "0000")).toEqual({ status: "wrong" });
    expect(await enterPin(token, "0000")).toEqual({ status: "blocked" });
    expect(await enterPin(token, PIN)).toEqual({ status: "blocked" });
  });

  it("start afresh on the page when the owner removes the PIN; staff cannot", async () => {
    const { residentId, token, session } = await privateThread();
    const reset = (client: Client) =>
      client.rpc("reset_resident_pin", { p_resident_id: residentId });
    expect((await reset(staff.client)).error?.code).toBe("42501");
    expect((await reset(stranger.client)).error?.code).toBe("42501");
    expect((await reset(owner.client)).error).toBeNull();
    expect((await read(token, "owner", session)).error?.hint).toBe("pin_needed");
    const fresh = (await setPin(token, "8052")).data!;
    // Whoever chose the new PIN does not get the old messages; the owner keeps them.
    expect((await read(token, "owner", fresh)).data).toEqual([]);
    expect((await threads(owner.client, residentId)).data).toHaveLength(1);
    await send(token, "owner", "It is me again", fresh);
    expect((await read(token, "owner", fresh)).data).toHaveLength(1);
  });

  it("refuses PINs anyone would guess", async () => {
    const { token } = await resident();
    for (const pin of ["1111", "1234"])
      expect((await setPin(token, pin)).error?.hint).toBe("pin_easy");
    for (const pin of ["12", "12a4", "73915"])
      expect((await setPin(token, pin)).error?.hint).toBe("pin_digits");
  });

  it("keep their photos from staff and from other hostels", async () => {
    const { token, messageId } = await privateThread();
    const files = (client: Client) => client.storage.from(BUCKET);
    const png = new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });
    const attach = (path: string) =>
      admin.rpc("resident_home_message_photo", {
        p_token: token,
        p_message_id: messageId,
        p_path: path,
      });
    // Filed as an office photo it would be open to staff, so that is refused.
    const wrongFolder = `${hostelId}/office/${messageId}/a.png`;
    expect((await attach(wrongFolder)).error?.hint).toBe("resident_link");

    const path = `${hostelId}/owner/${messageId}/a.png`;
    expect((await files(admin).upload(path, png)).error).toBeNull();
    try {
      expect((await attach(path)).error).toBeNull();
      expect((await files(owner.client).download(path)).error).toBeNull();
      for (const client of [staff.client, stranger.client, anonClient()]) {
        expect((await files(client).download(path)).error).not.toBeNull();
        expect((await files(client).createSignedUrl(path, 60)).error).not.toBeNull();
      }
      const { data: listed } = await files(staff.client).list(`${hostelId}/owner/${messageId}`);
      expect(listed ?? []).toEqual([]);
      expect((await files(staff.client).upload(`${path}2.png`, png)).error).not.toBeNull();
    } finally {
      await files(admin).remove([path]);
    }
  });
});

describe("a photo in the hostel's reply", () => {
  it("is added only by its writer, to a new message, in the right folder", async () => {
    const { residentId, token } = await resident();
    await setPin(token);
    const write = async (client: Client, audience: string) => {
      const { data, error } = await client.rpc("message_resident", {
        p_resident_id: residentId,
        p_audience: audience,
        p_body: "See the photo",
      });
      expect(error).toBeNull();
      return (data as { message_id: string }).message_id;
    };
    const attach = async (client: Client, id: string, folder: string) =>
      (
        await client.rpc("message_photo", {
          p_message_id: id,
          p_path: `${hostelId}/${folder}/${id}/a.png`,
        })
      ).error;

    const toOffice = await write(staff.client, "office");
    expect((await attach(stranger.client, toOffice, "office"))?.hint).toBe("thread_missing");
    expect((await attach(owner.client, toOffice, "office"))?.hint).toBe("thread_missing");
    expect((await attach(anonClient(), toOffice, "office"))?.code).toBe("42501");
    expect(await attach(staff.client, toOffice, "office")).toBeNull();
    // One photo for each message.
    expect((await attach(staff.client, toOffice, "office"))?.hint).toBe("thread_missing");

    // Filed as an office photo, a private one would be open to staff.
    const toOwner = await write(owner.client, "owner");
    expect((await attach(staff.client, toOwner, "owner"))?.hint).toBe("thread_missing");
    expect((await attach(owner.client, toOwner, "office"))?.hint).toBe("thread_missing");
    expect(await attach(owner.client, toOwner, "owner")).toBeNull();
  });
});

it("erasing a resident removes their conversations, photos and PIN", async () => {
  const { residentId, allocationId, token, messageId } = await privateThread();
  await send(token, "office", "Something personal");
  const path = `${hostelId}/owner/${messageId}/b.png`;
  await admin.rpc("resident_home_message_photo", {
    p_token: token,
    p_message_id: messageId,
    p_path: path,
  });
  await owner.client.rpc("vacate_allocation", {
    p_allocation_id: allocationId,
    p_move_out_date: daysFromToday(0),
    p_reason: "moved_out",
    p_mark_vacated: true,
  });
  const { error } = await owner.client.rpc("erase_resident", {
    p_resident_id: residentId,
    p_reason: "Asked to be forgotten",
  });
  expect(error).toBeNull();
  expect((await threads(admin, residentId)).data).toEqual([]);
  const left = await sql`select 1 from private.resident_pins where resident_id = ${residentId}`;
  expect(left).toHaveLength(0);
  const queued = await sql`delete from public.file_deletions where path = ${path} returning 1`;
  expect(queued).toHaveLength(1);
});

it("the owner's export holds both conversations", async () => {
  const { residentId, token } = await privateThread();
  await send(token, "office", "For the office");
  const { data, error } = await owner.client.rpc("export_hostel_data", { p_hostel_id: hostelId });
  expect(error).toBeNull();
  const exported = data as unknown as {
    resident_threads: { resident_id: string }[];
    resident_thread_messages: { body: string }[];
  };
  expect(exported.resident_threads.filter((t) => t.resident_id === residentId)).toHaveLength(2);
  expect(exported.resident_thread_messages.map((m) => m.body)).toContain("For the office");
});
