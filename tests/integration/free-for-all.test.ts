import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { setFreeForAll } from "../support/billing";
import { connectToDatabase } from "../support/db";
import { createUserFactory, type TestUser } from "../support/supabase";

/**
 * Free for everyone (billing_settings.free_for_all): no trial end, no plan
 * limits and no billing emails while it is on; a new trial for everyone
 * without a paid plan when it is turned off.
 */
const { admin, createUser, createHostel, cleanup } = createUserFactory();
const sql = connectToDatabase();

let wasFree: boolean;
let owner: TestUser;
let hostelId: string;
let platformAdmin: TestUser;

const DAY = 86_400_000;
const daysFromNow = (days: number) => new Date(Date.now() + days * DAY).toISOString();

beforeAll(async () => {
  wasFree = await setFreeForAll(admin, true);
  owner = await createUser({ fullName: "Free Owner" });
  hostelId = (await createHostel(owner.id)).id;
  platformAdmin = await createUser({ profile: { role: "platform_admin" } });
  const { error } = await admin
    .from("subscriptions")
    .update({ trial_ends_at: daysFromNow(-365) })
    .eq("owner_id", owner.id);
  expect(error).toBeNull();
});

afterAll(async () => {
  await setFreeForAll(admin, wasFree);
  await cleanup();
  await sql.end();
});

class Rollback extends Error {}

/** Runs `work` in a transaction that is always undone. */
async function undone(work: (tx: typeof sql) => Promise<void>) {
  await sql
    .begin(async (tx) => {
      await work(tx as unknown as typeof sql);
      throw new Rollback();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Rollback)) throw error;
    });
}

describe("while it is free", () => {
  it("lets an owner whose trial ended a year ago work, and says so", async () => {
    const { error } = await owner.client.from("hostels").update({ floors: 4 }).eq("id", hostelId);
    expect(error).toBeNull();
    const { data } = await owner.client.rpc("hostel_account_state", { p_hostel_id: hostelId });
    expect(data).toMatchObject({ free: true, can_write: true });
    const overview = await owner.client.rpc("billing_overview");
    expect(overview.data).toMatchObject({ free: true, subscription: { can_write: true } });
  });

  it("has no plan limits", async () => {
    await undone(async (tx) => {
      await tx`update public.plans set max_hostels = 1, max_staff = 0, max_beds = 1
                where id = (select plan_id from public.subscriptions where owner_id = ${owner.id})`;
      for (const what of ["beds", "hostels", "staff"]) {
        await tx`select private.check_plan_limit(${owner.id}, ${what})`;
      }
      await tx`insert into public.hostels
                 (owner_id, name, type, status, phone, address, city, state, pincode, floors)
               select owner_id, 'Second', type, status, phone, address, city, state, pincode, floors
                 from public.hostels where id = ${hostelId}`;
    });
  });

  it("sends no billing email and ends no trial", async () => {
    await undone(async (tx) => {
      const [before] = await tx`select count(*)::int as n from public.email_outbox`;
      const [run] = await tx`select private.billing_run() as result`;
      expect(run!.result).toEqual({ reminders: 0, read_only: 0, ended: 0 });
      const [after] = await tx`select count(*)::int as n from public.email_outbox`;
      expect(after!.n).toBe(before!.n);
      const [sub] = await tx`select status from public.subscriptions where owner_id = ${owner.id}`;
      expect(sub!.status).toBe("trialing");
    });
  });

  it("still refuses an owner the switch", async () => {
    const direct = await owner.client
      .from("billing_settings")
      .update({ free_for_all: false })
      .eq("id", true)
      .select();
    expect(direct.error?.code).toBe("42501");
    const rpc = await owner.client.rpc("admin_save_billing_settings", {
      p_settings: { free_for_all: false },
    });
    expect(rpc.error?.code).toBe("42501");
  });
});

describe("when charging starts again", () => {
  /** Everything admin_save_billing_settings needs, as the form sends it. */
  async function save(tx: typeof sql, free: boolean | null) {
    const claims = JSON.stringify({ sub: platformAdmin.id, role: "authenticated", aal: "aal2" });
    await tx`select set_config('request.jwt.claims', ${claims}, true)`;
    await tx`
      select private.admin_save_billing_settings(
        (to_jsonb(b) - 'free_for_all')
        || case when ${free === null} then '{}'::jsonb
                else jsonb_build_object('free_for_all', ${free ?? false}::boolean) end)
        from public.billing_settings b`;
  }

  it("gives everyone without a paid plan a new trial, and leaves paid plans alone", async () => {
    const [paying, cancelled] = await Promise.all([createUser(), createUser()]);
    await Promise.all([createHostel(paying.id), createHostel(cancelled.id)]);
    await undone(async (tx) => {
      await tx`update public.subscriptions
                  set status = 'active', current_period_start = now(),
                      current_period_end = now() + interval '20 days'
                where owner_id = ${paying.id}`;
      // A plan that was cancelled and ran out while everything was free.
      await tx`update public.subscriptions
                  set status = 'active', cancel_at_period_end = true,
                      current_period_start = now() - interval '40 days',
                      current_period_end = now() - interval '10 days'
                where owner_id = ${cancelled.id}`;
      await save(tx, false);

      const rows = await tx`
        select s.owner_id, s.status, private.account_can_write(s.owner_id) as can_write,
               s.trial_ends_at > now() + interval '1 day' as fresh
          from public.subscriptions s
         where s.owner_id in (${owner.id}, ${paying.id}, ${cancelled.id})`;
      const by = Object.fromEntries(rows.map((row) => [row.owner_id, row]));
      expect(by[owner.id]).toMatchObject({ status: "trialing", can_write: true, fresh: true });
      expect(by[cancelled.id]).toMatchObject({ status: "trialing", can_write: true, fresh: true });
      expect(by[paying.id]).toMatchObject({ status: "active", can_write: true });
      const [log] = await tx`
        select details from public.admin_audit_log
         where actor_id = ${platformAdmin.id} order by created_at desc limit 1`;
      expect(log!.details).toMatchObject({ free_for_all: false });
    });
  });

  it("keeps the switch as it is when a caller does not mention it", async () => {
    await undone(async (tx) => {
      await save(tx, null);
      const [row] = await tx`select free_for_all from public.billing_settings`;
      expect(row!.free_for_all).toBe(true);
    });
  });
});
