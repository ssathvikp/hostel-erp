import { createHash, randomBytes, randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { connectToDatabase } from "../support/db";
import { daysFromToday, feeFixtures, monthStart } from "../support/fees";
import { anonClient, createUserFactory, type Client, type TestUser } from "../support/supabase";

/**
 * Residents' usernames and passwords. What matters most: one resident never
 * reaches another, the hostel never learns a password, and a stranger can
 * neither guess one nor keep a resident out.
 */
const { admin, createUser, createHostel, cleanup } = createUserFactory();
const sql = connectToDatabase();
let owner: TestUser;
let staff: TestUser;
let stranger: TestUser;
let outsider: TestUser;
let hostelId: string;
let otherHostelId: string;
const fees = feeFixtures(admin, () => owner);
const addresses: string[] = [];

beforeAll(async () => {
  owner = await createUser({ fullName: "Key Owner" });
  stranger = await createUser();
  hostelId = (await createHostel(owner.id, { name: "Key PG" })).id;
  otherHostelId = (await createHostel(stranger.id)).id;
  staff = await createUser({ profile: { role: "staff", hostel_id: hostelId } });
  outsider = await createUser({ profile: { role: "staff", hostel_id: otherHostelId } });
});

afterAll(async () => {
  await sql`delete from private.resident_sign_in_attempts where address_hash = any(${addresses})`;
  await cleanup();
  await sql.end();
});

/** A made-up address, so that tests do not count each other's tries. */
function place() {
  const address = randomUUID();
  addresses.push(address);
  return address;
}
const newPassword = () => `Tea-${randomBytes(6).toString("hex")}`;
/** As the server does. */
const pageOf = (session: string) =>
  createHash("sha256").update(`page:${session}`).digest("hex").slice(0, 48);
/** Unlikely to be taken by another test or the demo data. */
const newName = () => `t${randomBytes(4).toString("hex")}`;

async function resident(hostel = hostelId, overrides: Record<string, unknown> = {}) {
  const residentId = await fees.resident(hostel, { full_name: "Kiran Rao", ...overrides });
  const bedId = await fees.bed(hostel);
  const allocationId = await fees.stay(hostel, residentId, bedId, monthStart(-1));
  const { data } = await admin.from("beds").select("bed_label").eq("id", bedId).single();
  // A bed's label already starts with its room: "X1-A".
  const place = data!.bed_label.toLowerCase();
  return { residentId, allocationId, place };
}

const create = (client: Client, residentId: string, name: string) =>
  client.rpc("create_resident_account", { p_resident_id: residentId, p_name: name });
const account = async (residentId: string) =>
  (await staff.client.rpc("resident_account", { p_resident_id: residentId })).data as {
    username: string;
    has_password: boolean;
    is_on: boolean;
    setup_expires_at: string | null;
    last_sign_in_at: string | null;
  } | null;
const finish = (setup: string, password: string) =>
  admin.rpc("resident_finish_setup", { p_setup: setup, p_password: password });
const signIn = async (username: string, password: string, address = place()) => {
  const { data, error } = await admin.rpc("resident_sign_in", {
    p_username: username,
    p_password: password,
    p_address_hash: address,
  });
  if (error) throw error;
  return data as { status: string; session?: string };
};
const home = async (token: string) => {
  const { data, error } = await admin.rpc("resident_home", { p_token: token });
  if (error) throw error;
  return data as { resident_name: string } | null;
};
const turn = (residentId: string, on: boolean) =>
  staff.client.rpc("turn_resident_account", { p_resident_id: residentId, p_on: on });
const makeLink = async (residentId: string, regenerate = false) =>
  (
    await staff.client.rpc("resident_link", {
      p_resident_id: residentId,
      p_regenerate: regenerate,
    })
  ).data!;
const change = (token: string, password: string, session = "", current = "") =>
  admin.rpc("resident_home_password", {
    p_token: token,
    p_session: session,
    p_current: current,
    p_password: password,
  });

/** A resident who has chosen a password and is signed in. */
async function signedIn(overrides: Record<string, unknown> = {}) {
  const person = await resident(hostelId, overrides);
  const { data: setup, error } = await create(staff.client, person.residentId, newName());
  if (error) throw error;
  const password = newPassword();
  const { data: session, error: failed } = await finish(setup, password);
  if (failed) throw failed;
  const { username } = (await account(person.residentId))!;
  return { ...person, username, password, session, token: pageOf(session) };
}

describe("making the account", () => {
  it("names it after the resident, room and bed, and adds a number when taken", async () => {
    const name = newName();
    const first = await resident();
    expect(await account(first.residentId)).toBeNull();
    expect((await create(staff.client, first.residentId, name)).data).toMatch(/^[0-9a-f]{48}$/);
    expect(await account(first.residentId)).toMatchObject({
      username: `${name}-${first.place}`,
      has_password: false,
      is_on: true,
      last_sign_in_at: null,
    });
    expect((await create(owner.client, first.residentId, name)).error?.hint).toBe("account_exists");

    // The same name, room and bed in another hostel: unique across all.
    const twin = await fees.resident(otherHostelId);
    const { data: room } = await admin
      .from("rooms")
      .insert({
        hostel_id: otherHostelId,
        room_number: first.place.split("-")[0].toUpperCase(),
        floor: 1,
        sharing_type: "single",
        capacity: 1,
      })
      .select("id")
      .single();
    const { data: beds } = await admin.from("beds").select("id").eq("room_id", room!.id);
    const { error } = await admin.from("allocations").insert({
      hostel_id: otherHostelId,
      resident_id: twin,
      bed_id: beds![0].id,
      room_id: room!.id,
      start_date: monthStart(-1),
      created_by: stranger.id,
    });
    expect(error).toBeNull();
    expect((await create(stranger.client, twin, name)).error).toBeNull();
    const { data } = await stranger.client.rpc("resident_account", { p_resident_id: twin });
    expect(data).toMatchObject({ username: `${name}-${first.place}-2` });
  });

  it("needs a bed, and a name made of plain letters", async () => {
    const waiting = await fees.resident(hostelId);
    expect((await create(staff.client, waiting, newName())).error?.hint).toBe("account_no_bed");
    const { residentId } = await resident();
    for (const name of ["", "Asha", "a b", "a--b", "x".repeat(31), "अशा"]) {
      expect((await create(staff.client, residentId, name)).error?.hint, name).toBe(
        "username_name",
      );
    }
  });

  it("keeps the username through a move until the office updates it", async () => {
    const me = await signedIn();
    const newBed = await fees.bed(hostelId);
    const moved = await owner.client.rpc("transfer_allocation", {
      p_allocation_id: me.allocationId,
      p_new_bed_id: newBed,
      p_move_date: daysFromToday(0),
    });
    expect(moved.error).toBeNull();
    // Still signed in, in the new room.
    expect(await home(me.token)).not.toBeNull();
    expect((await account(me.residentId))!.username).toBe(me.username);

    const name = newName();
    const { data: fresh } = await staff.client.rpc("update_resident_username", {
      p_resident_id: me.residentId,
      p_name: name,
    });
    expect(fresh).toMatch(new RegExp(`^${name}-x\\d+-`));
    expect((await signIn(me.username, me.password)).status).toBe("wrong");
    expect((await signIn(fresh!, me.password)).status).toBe("ok");
  });

  it("is closed to other hostels, visitors and direct reading", async () => {
    const { residentId } = await signedIn();
    const fresh = await resident();
    for (const client of [stranger.client, outsider.client, anonClient()]) {
      const who = { p_resident_id: residentId };
      const refusals = await Promise.all([
        client.rpc("resident_account", who),
        client.rpc("resident_account_setup_link", who),
        client.rpc("turn_resident_account", { ...who, p_on: false }),
        client.rpc("update_resident_username", { ...who, p_name: "mine" }),
        create(client, fresh.residentId, "mine"),
      ]);
      expect(refusals.map(({ error }) => error?.code)).toEqual(Array(5).fill("42501"));
    }
    // The resident's side is for the server alone, whoever asks.
    for (const client of [anonClient(), owner.client, staff.client]) {
      const refusals = await Promise.all([
        client.rpc("resident_setup", { p_setup: "a" }),
        client.rpc("resident_finish_setup", { p_setup: "a", p_password: "b" }),
        client.rpc("resident_sign_in", { p_username: "a", p_password: "b", p_address_hash: "c" }),
        client.rpc("resident_sign_out", { p_session: "a" }),
        client.rpc("resident_home_account", { p_token: "a", p_session: "b" }),
        client.rpc("resident_home_password", {
          p_token: "a",
          p_session: "b",
          p_current: "c",
          p_password: "d",
        }),
      ]);
      expect(refusals.map(({ error }) => error?.code)).toEqual(Array(6).fill("42501"));
    }
    const grants = await sql`
      select table_name from information_schema.role_table_grants
       where table_schema = 'private' and grantee in ('anon', 'authenticated', 'service_role')
         and table_name like any (array['resident_account%', 'resident_sign_in%'])`;
    expect(grants).toEqual([]);
  });

  it("stores no password, session or set-up link as it is", async () => {
    const me = await signedIn();
    const setup = (
      await staff.client.rpc("resident_account_setup_link", { p_resident_id: me.residentId })
    ).data!;
    const [row] = await sql`
      select to_jsonb(a)::text || (select jsonb_agg(s)::text from private.resident_account_sessions s
                                    where s.resident_id = a.resident_id) as kept
        from private.resident_accounts a where a.resident_id = ${me.residentId}`;
    expect(row.kept).toContain("$2a$10$");
    for (const secret of [me.password, me.session, me.token, setup]) {
      expect(row.kept).not.toContain(secret);
    }
  });
});

describe("the set-up link", () => {
  it("works once, and looking at it does not use it up", async () => {
    const { residentId } = await resident();
    const setup = (await create(staff.client, residentId, newName())).data!;
    for (let i = 0; i < 2; i++) {
      const { data } = await admin.rpc("resident_setup", { p_setup: setup });
      expect(data).toMatchObject({ hostel_name: "Key PG", resident_name: "Kiran" });
    }
    // Two taps at once still make one sign-in.
    const both = await Promise.all([finish(setup, newPassword()), finish(setup, newPassword())]);
    expect(both.map(({ error }) => error?.hint ?? "ok").sort()).toEqual(["ok", "setup_dead"]);
    expect((await admin.rpc("resident_setup", { p_setup: setup })).data).toBeNull();
    expect((await finish(setup, newPassword())).error?.hint).toBe("setup_dead");
  });

  it("stops when it is too old, replaced or the account is off", async () => {
    const { residentId } = await resident();
    const first = (await create(staff.client, residentId, newName())).data!;
    const again = async () =>
      (await staff.client.rpc("resident_account_setup_link", { p_resident_id: residentId })).data!;
    const second = await again();
    expect((await finish(first, newPassword())).error?.hint).toBe("setup_dead");

    const [{ days }] = await sql`
      select round(extract(epoch from setup_expires_at - now()) / 86400)::int as days
        from private.resident_accounts where resident_id = ${residentId}`;
    expect(days).toBe(7);
    await sql`update private.resident_accounts set setup_expires_at = now() - interval '1 second'
               where resident_id = ${residentId}`;
    expect((await finish(second, newPassword())).error?.hint).toBe("setup_dead");

    const third = await again();
    await turn(residentId, false);
    expect((await finish(third, newPassword())).error?.hint).toBe("setup_dead");
    const off = await staff.client.rpc("resident_account_setup_link", {
      p_resident_id: residentId,
    });
    expect(off.error?.hint).toBe("account_missing");
    await turn(residentId, true);
    expect((await finish(third, newPassword())).error?.hint).toBe("setup_dead");
  });

  it("refuses a password that is short or easy to guess, and can be tried again", async () => {
    const phone = `9${String(Date.now()).slice(-9)}`;
    const { residentId } = await resident(hostelId, { full_name: "Saranya Devi", phone });
    const name = newName();
    const setup = (await create(staff.client, residentId, name)).data!;
    const { username } = (await account(residentId))!;
    expect((await finish(setup, "Ab3$xyz")).error?.hint).toBe("password_short");
    expect((await finish(setup, "x1".repeat(101))).error?.hint).toBe("password_long");
    for (const easy of [
      username,
      username.replaceAll("-", "").toUpperCase(),
      phone,
      `+91 ${phone}`,
      `me${phone}`,
      "14-05-2002",
      "12345678",
      "aaaaaaaaaa",
      "Password@123",
      "saranya1234",
      "SaranyaDevi1",
      `${name}2027`,
    ]) {
      expect((await finish(setup, easy)).error?.hint, easy).toBe("password_easy");
    }
    expect((await finish(setup, "மழைக்காலம் 7")).error).toBeNull();
    expect((await signIn(username, "மழைக்காலம் 7")).status).toBe("ok");
    expect((await signIn(username, "மழைக்காலம் 8")).status).toBe("wrong");
  });

  it("signs out other phones when it replaces a forgotten password", async () => {
    const me = await signedIn();
    const setup = (
      await staff.client.rpc("resident_account_setup_link", { p_resident_id: me.residentId })
    ).data!;
    // Until it is used, nothing changes for them.
    expect(await home(me.token)).not.toBeNull();
    expect((await signIn(me.username, me.password)).status).toBe("ok");
    const next = newPassword();
    expect((await finish(setup, next)).error).toBeNull();
    expect(await home(me.token)).toBeNull();
    expect((await signIn(me.username, me.password)).status).toBe("wrong");
    expect((await signIn(me.username, next)).status).toBe("ok");
  });
});

describe("signing in", () => {
  it("opens their own page and nobody else's", async () => {
    const me = await signedIn({ full_name: "Asha One" });
    const other = await signedIn({ full_name: "Bina Two" });
    expect((await home(me.token))?.resident_name).toBe("Asha");
    expect((await home(other.token))?.resident_name).toBe("Bina");

    const { status, session } = await signIn(`  ${me.username.toUpperCase()} `, me.password);
    expect(status).toBe("ok");
    expect((await home(pageOf(session!)))?.resident_name).toBe("Asha");
    expect((await account(me.residentId))!.last_sign_in_at).not.toBeNull();
    expect((await signIn(other.username, me.password)).status).toBe("wrong");

    // The address needs the cookie it came with.
    const via = async (token: string, cookie: string) =>
      (
        (await admin.rpc("resident_home_account", { p_token: token, p_session: cookie })).data as {
          via: string;
        }
      ).via;
    expect(await via(me.token, me.session)).toBe("session");
    expect(await via(me.token, other.session)).toBe("elsewhere");
    expect(await via(me.token, "")).toBe("elsewhere");
    expect(await via(await makeLink(me.residentId), "")).toBe("link");
    // The secret in the cookie is not itself an address.
    expect(await home(me.session)).toBeNull();

    // What they send is theirs.
    await admin.rpc("resident_home_send", {
      p_token: me.token,
      p_audience: "office",
      p_session: "",
      p_body: "Is the lift working?",
    });
    const { data: threads } = await staff.client
      .from("resident_threads")
      .select("resident_id")
      .in("resident_id", [me.residentId, other.residentId]);
    expect(threads).toEqual([{ resident_id: me.residentId }]);
  });

  it("says the same for an unknown username, a wrong password and one that is off", async () => {
    const me = await signedIn();
    const off = await signedIn();
    await turn(off.residentId, false);
    const unset = await resident();
    await create(staff.client, unset.residentId, newName());
    const { username: noPassword } = (await account(unset.residentId))!;
    const answers = [
      await signIn(me.username, "not it at all"),
      await signIn(off.username, off.password),
      await signIn(noPassword, ""),
      await signIn(`nobody-${randomUUID()}`, me.password),
      await signIn("", ""),
    ];
    expect(answers).toEqual(Array(5).fill({ status: "wrong" }));
  });

  it("takes about as long for an unknown username as for a wrong password", async () => {
    const me = await signedIn();
    const median = async (username: () => string) => {
      const times: number[] = [];
      for (let i = 0; i < 5; i++) {
        const started = performance.now();
        await signIn(username(), "not it at all");
        times.push(performance.now() - started);
      }
      return times.sort((a, b) => a - b)[2];
    };
    await median(() => me.username);
    const wrong = await median(() => me.username);
    const unknown = await median(() => `nobody-${randomUUID()}`);
    // Without the slow hash on both, one would be many times the other.
    expect(Math.max(wrong, unknown) / Math.min(wrong, unknown)).toBeLessThan(2.5);
  });

  it("waits after 5 wrong tries from one address, and only there", async () => {
    const me = await signedIn();
    const attacker = place();
    for (let i = 0; i < 5; i++) {
      expect((await signIn(me.username, `guess ${i}`, attacker)).status).toBe("wrong");
    }
    expect((await signIn(me.username, me.password, attacker)).status).toBe("locked");
    expect((await signIn(me.username, me.password)).status).toBe("ok");
    // An unknown username locks in the same way, so a lock tells nothing.
    const nobody = `nobody-${randomUUID()}`;
    const elsewhere = place();
    for (let i = 0; i < 5; i++) await signIn(nobody, "guess", elsewhere);
    expect((await signIn(nobody, "guess", elsewhere)).status).toBe("locked");

    await sql`update private.resident_sign_in_attempts
                 set attempted_at = attempted_at - interval '16 minutes'
               where address_hash = ${attacker}`;
    expect((await signIn(me.username, me.password, attacker)).status).toBe("ok");
  });

  it("counts tries sent at the same moment", async () => {
    const me = await signedIn();
    const attacker = place();
    const answers = await Promise.all(
      Array.from({ length: 12 }, (_, i) => signIn(me.username, `guess ${i}`, attacker)),
    );
    expect(answers.filter(({ status }) => status === "wrong")).toHaveLength(5);
  });

  it("limits one address trying many usernames", async () => {
    const me = await signedIn();
    const attacker = place();
    await sql`insert into private.resident_sign_in_attempts (username_hash, address_hash, succeeded)
              select 'many-' || n, ${attacker}, false from generate_series(1, 30) n`;
    expect((await signIn(me.username, me.password, attacker)).status).toBe("locked");
  });

  it("slows a crowd of strangers without keeping the resident from their usual place", async () => {
    const me = await signedIn();
    const usual = place();
    expect((await signIn(me.username, me.password, usual)).status).toBe("ok");
    const key = createHash("sha256").update(me.username).digest("hex");
    await sql`insert into private.resident_sign_in_attempts (username_hash, address_hash, succeeded)
              select ${key}, 'crowd-' || n, false from generate_series(1, 20) n`;
    expect((await signIn(me.username, me.password)).status).toBe("locked");
    expect((await signIn(me.username, me.password, usual)).status).toBe("ok");
    // Whoever is already signed in, or has the private link, is not affected.
    expect(await home(me.token)).not.toBeNull();
    await sql`delete from private.resident_sign_in_attempts where address_hash like 'crowd-%'`;
  });
});

describe("when a sign-in ends", () => {
  it("ends on sign out, on that phone only", async () => {
    const me = await signedIn();
    const second = (await signIn(me.username, me.password)).session!;
    await admin.rpc("resident_sign_out", { p_session: me.session });
    expect(await home(me.token)).toBeNull();
    expect(await home(pageOf(second))).not.toBeNull();
  });

  it("ends by itself after 30 days", async () => {
    const me = await signedIn();
    const [{ days }] = await sql`
      select round(extract(epoch from expires_at - now()) / 86400)::int as days
        from private.resident_account_sessions where resident_id = ${me.residentId}`;
    expect(days).toBe(30);
    await sql`update private.resident_account_sessions set expires_at = now()
               where resident_id = ${me.residentId}`;
    expect(await home(me.token)).toBeNull();
  });

  it("ends when the account is turned off, and does not come back with it", async () => {
    const me = await signedIn();
    await turn(me.residentId, false);
    expect(await home(me.token)).toBeNull();
    await turn(me.residentId, true);
    expect(await home(me.token)).toBeNull();
    expect((await signIn(me.username, me.password)).status).toBe("ok");
  });

  it("ends when they leave their bed", async () => {
    const me = await signedIn();
    const link = await makeLink(me.residentId);
    const { error } = await owner.client.rpc("vacate_allocation", {
      p_allocation_id: me.allocationId,
      p_move_out_date: daysFromToday(0),
      p_reason: "moved_out",
      p_mark_vacated: true,
    });
    expect(error).toBeNull();
    expect(await home(link)).toBeNull();
    expect(await home(me.token)).toBeNull();
    expect((await signIn(me.username, me.password)).status).toBe("wrong");
    const left = await sql`select 1 from private.resident_account_sessions
                            where resident_id = ${me.residentId}`;
    expect(left).toHaveLength(0);
  });

  it("goes with everything else when the resident is erased", async () => {
    const me = await signedIn();
    await owner.client.rpc("vacate_allocation", {
      p_allocation_id: me.allocationId,
      p_move_out_date: daysFromToday(0),
      p_reason: "moved_out",
      p_mark_vacated: true,
    });
    const { error } = await owner.client.rpc("erase_resident", {
      p_resident_id: me.residentId,
      p_reason: "Asked to be forgotten",
    });
    expect(error).toBeNull();
    const kept = await sql`select 1 from private.resident_accounts
                            where resident_id = ${me.residentId}`;
    expect(kept).toHaveLength(0);
  });
});

describe("a password from their own page", () => {
  it("needs the present one when signed in, and signs out other phones", async () => {
    const me = await signedIn();
    const second = pageOf((await signIn(me.username, me.password)).session!);
    const next = newPassword();
    expect((await change(me.token, next, me.session, "wrong one")).data).toEqual({
      status: "wrong",
    });
    // The address alone, without the cookie, cannot.
    expect((await change(me.token, next, "", me.password)).error?.hint).toBe("resident_link");
    const { data } = await change(me.token, next, me.session, me.password);
    const { status, session } = data as { status: string; session: string };
    expect(status).toBe("ok");
    expect(await home(pageOf(session))).not.toBeNull();
    expect(await home(me.token)).toBeNull();
    expect(await home(second)).toBeNull();
    expect((await signIn(me.username, next)).status).toBe("ok");
  });

  it("stops guessing the present one", async () => {
    const me = await signedIn();
    for (let i = 0; i < 5; i++) await change(me.token, newPassword(), me.session, `guess ${i}`);
    expect((await change(me.token, newPassword(), me.session, me.password)).data).toEqual({
      status: "locked",
    });
  });

  it("can be chosen from the private link, and goes when that link is replaced", async () => {
    const me = await signedIn();
    const link = await makeLink(me.residentId);
    const chosen = newPassword();
    expect((await change(link, chosen)).data).toEqual({ status: "ok" });
    const { session } = await signIn(me.username, chosen);
    expect(await home(pageOf(session!))).not.toBeNull();

    // Whoever had the old link may have chosen it.
    const fresh = await makeLink(me.residentId, true);
    expect(await home(pageOf(session!))).toBeNull();
    expect((await signIn(me.username, chosen)).status).toBe("wrong");
    expect((await change(link, newPassword())).error?.hint).toBe("resident_link");

    // One chosen through a set-up link stays; the phones are signed out.
    const setup = (
      await staff.client.rpc("resident_account_setup_link", { p_resident_id: me.residentId })
    ).data!;
    const kept = newPassword();
    const again = (await finish(setup, kept)).data!;
    await makeLink(me.residentId, true);
    expect(await home(fresh)).toBeNull();
    expect(await home(pageOf(again))).toBeNull();
    expect((await signIn(me.username, kept)).status).toBe("ok");
  });

  it("needs an account the office made", async () => {
    const { residentId } = await resident();
    const link = await makeLink(residentId);
    expect((await change(link, newPassword())).error?.hint).toBe("account_missing");
  });
});

it("puts usernames in the owner's export, without any hash", async () => {
  const me = await signedIn();
  const { data, error } = await owner.client.rpc("export_hostel_data", { p_hostel_id: hostelId });
  expect(error).toBeNull();
  const { resident_accounts: accounts } = data as { resident_accounts: Record<string, unknown>[] };
  const mine = accounts.find((row) => row.resident_id === me.residentId)!;
  expect(mine.username).toBe(me.username);
  expect(Object.keys(mine).sort()).toEqual([
    "created_at",
    "last_sign_in_at",
    "password_set_at",
    "resident_id",
    "turned_off_at",
    "username",
  ]);
  const { data: other } = await stranger.client.rpc("export_hostel_data", {
    p_hostel_id: otherHostelId,
  });
  expect(JSON.stringify(other)).not.toContain(me.username);
});

it("sends phone notifications to a signed-in phone until it signs out", async () => {
  const me = await signedIn();
  const link = await makeLink(me.residentId);
  const phone = {
    p_endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
    p_p256dh: "B".repeat(87),
    p_auth: "a".repeat(22),
  };
  const on = (token: string) =>
    admin.rpc("resident_home_push_on", { p_token: token, ...phone, p_language: "hi" });
  const reached = async () =>
    (
      await admin.rpc("push_residents", { p_hostel_id: hostelId, p_resident_id: me.residentId })
    ).data!.map(({ token }) => token);
  const isOn = async (token: string) =>
    (await admin.rpc("resident_home_push_is_on", { p_token: token, p_endpoint: phone.p_endpoint }))
      .data;
  // The same phone, by the link and then signed in: it hears once.
  expect((await on(link)).error).toBeNull();
  expect(await reached()).toEqual([link]);
  expect((await on(me.token)).error).toBeNull();
  // Never the key: only "me", which needs the cookie.
  expect(await reached()).toEqual(["me"]);
  expect([await isOn(me.token), await isOn(link)]).toEqual([true, false]);
  expect((await on(link)).error).toBeNull();
  expect(await reached()).toEqual([link]);
  await on(me.token);
  await admin.rpc("resident_sign_out", { p_session: me.session });
  expect(await reached()).toEqual([]);
});

it("lets a resident withdraw their consent and agree again, keeping every date", async () => {
  const me = await signedIn();
  const other = await signedIn();
  const link = await makeLink(me.residentId);
  const agree = (token: string, version: string) =>
    admin.rpc("resident_home_consent", { p_token: token, p_version: version });
  const withdraw = (client: Client, token: string) =>
    client.rpc("resident_home_withdraw_consent", { p_token: token });
  const shown = async (token: string) =>
    (await admin.rpc("resident_home_account", { p_token: token, p_session: "" })).data as {
      consent: { version: string } | null;
      consent_withdrawn_at: string | null;
    };
  expect(await shown(link)).toMatchObject({ consent: null, consent_withdrawn_at: null });
  await agree(link, "v1");
  await agree(link, "v2");
  await agree(other.token, "v2");
  expect((await shown(link)).consent?.version).toBe("v2");

  for (const client of [anonClient(), owner.client, staff.client]) {
    expect((await withdraw(client, link)).error?.code).toBe("42501");
  }
  expect((await withdraw(admin, "0".repeat(48))).error?.hint).toBe("resident_link");
  // From a signed-in phone. Both versions end; another resident's does not.
  expect((await withdraw(admin, me.token)).error).toBeNull();
  const after = await shown(link);
  expect(after.consent).toBeNull();
  expect(after.consent_withdrawn_at).not.toBeNull();
  expect((await shown(other.token)).consent?.version).toBe("v2");
  // The stay goes on, and the page asks again.
  expect(await home(link)).toMatchObject({ consent_version: null, resident_name: "Kiran" });

  await agree(link, "v2");
  expect((await shown(link)).consent?.version).toBe("v2");
  const { data: rows } = await staff.client
    .from("resident_consents")
    .select("notice_version, method, withdrawn_at")
    .eq("resident_id", me.residentId)
    .order("given_at");
  expect(rows!.map((row) => [row.notice_version, row.method, row.withdrawn_at !== null])).toEqual([
    ["v1", "resident_page", true],
    ["v2", "resident_page", true],
    ["v2", "resident_page", false],
  ]);
});
