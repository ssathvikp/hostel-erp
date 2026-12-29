import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { setFreeForAll } from "../support/billing";
import { connectToDatabase } from "../support/db";
import { daysFromToday, feeFixtures, monthStart } from "../support/fees";
import { residentRow } from "../support/residents";
import { createUserFactory, type TestUser } from "../support/supabase";
import { enrolTotp } from "../support/totp";

/**
 * Data export, resident erasure and account closure (E10-T10), run as the
 * owner, a staff member and another owner.
 */
const PERMISSION_DENIED = "42501";

const { admin, createUser, createHostel, cleanup } = createUserFactory();

const sql = connectToDatabase();

afterAll(async () => {
  await cleanup();
  await sql.end();
});

let owner: TestUser;
let otherOwner: TestUser;
let staff: TestUser;
let hostelId: string;

beforeAll(async () => {
  [owner, otherOwner] = await Promise.all([createUser(), createUser()]);
  hostelId = (await createHostel(owner.id, { name: "Privacy PG" })).id;
  await createHostel(otherOwner.id);
  staff = await createUser({ profile: { role: "staff", hostel_id: hostelId } });
});

async function resident(overrides: Parameters<typeof residentRow>[1] = {}) {
  const { data, error } = await admin
    .from("residents")
    .insert(residentRow(hostelId, overrides))
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

describe("export", () => {
  it("gives the owner every table of their hostel, without the ID hash, and records it", async () => {
    await resident({ full_name: "Exported Person" });
    const { data, error } = await owner.client.rpc("export_hostel_data", { p_hostel_id: hostelId });
    expect(error).toBeNull();
    const archive = data as { hostel: { name: string }; residents: Record<string, unknown>[] };
    expect(archive.hostel.name).toBe("Privacy PG");
    expect(archive.residents.map((r) => r.full_name)).toContain("Exported Person");
    expect(archive.residents[0]).not.toHaveProperty("id_proof_hash");
    for (const key of [
      "rooms",
      "beds",
      "allocations",
      "invoices",
      "payments",
      "complaints",
      "late_fee_rules",
      "gateway_payments",
    ]) {
      expect(archive).toHaveProperty(key);
    }

    const { data: log } = await owner.client.from("data_requests").select("kind, status");
    expect(log).toContainEqual({ kind: "export", status: "done" });
  });

  it("is refused to staff and to other owners", async () => {
    for (const client of [staff.client, otherOwner.client]) {
      const { error } = await client.rpc("export_hostel_data", { p_hostel_id: hostelId });
      expect(error?.code).toBe(PERMISSION_DENIED);
    }
  });
});

describe("erasure", () => {
  it("removes personal fields of a resident who left and keeps the record", async () => {
    const id = await resident({
      status: "vacated",
      email: "gone@example.com",
      guardian_name: "Parent",
      notes: "Allergic to dust",
    });
    const noReason = await owner.client.rpc("erase_resident", { p_resident_id: id, p_reason: "" });
    expect(noReason.error?.hint).toBe("reason_required");

    const { error } = await owner.client.rpc("erase_resident", {
      p_resident_id: id,
      p_reason: "Resident asked to be forgotten",
    });
    expect(error).toBeNull();

    const { data } = await admin.from("residents").select("*").eq("id", id).single();
    expect(data).toMatchObject({
      full_name: "Erased resident",
      phone: null,
      email: null,
      dob: null,
      gender: null,
      guardian_name: null,
      notes: null,
      id_proof_hash: null,
      id_proof_last4: null,
      permanent_address: null,
      status: "vacated",
    });
    expect(data!.erased_at).not.toBeNull();

    // It cannot be edited back, or erased twice.
    const edit = await owner.client
      .from("residents")
      .update({ notes: "back" })
      .eq("id", id)
      .select("id");
    expect(edit.error?.hint).toBe("resident_erased");
    const again = await owner.client.rpc("erase_resident", {
      p_resident_id: id,
      p_reason: "Asked again",
    });
    expect(again.error?.hint).toBe("resident_erased");
  });

  it("takes the name out of the complaints the owner picked, and no others", async () => {
    const id = await resident({
      full_name: "Ravi K. Teja",
      phone: "9845011122",
      status: "vacated",
    });
    let number = 9000;
    const raise = async (hostel: string, title: string, description: string) => {
      const { data: category } = await admin
        .from("complaint_categories")
        .select("id")
        .eq("hostel_id", hostel)
        .limit(1)
        .single();
      const { data, error } = await admin
        .from("complaints")
        .insert({
          hostel_id: hostel,
          number: ++number,
          category_id: category!.id,
          title,
          description,
          area: "Outside Ravi's room",
        })
        .select("id")
        .single();
      expect(error).toBeNull();
      return data!.id;
    };
    const picked = await raise(
      hostelId,
      "RAVI shouts at night",
      "Ravi Teja (9845011122) and Ravindra argue. Ask Ravi's roommate.",
    );
    const namesake = await raise(hostelId, "Ravi's fan", "The other Ravi");
    const { data: theirs } = await admin
      .from("hostels")
      .select("id")
      .eq("owner_id", otherOwner.id)
      .single();
    const elsewhere = await raise(theirs!.id, "Ravi elsewhere", "Another hostel");
    const comment = await owner.client.rpc("comment_complaint", {
      p_complaint_id: picked,
      p_note: "Spoke to Teja today",
    });
    expect(comment.error).toBeNull();

    const { error } = await owner.client.rpc("erase_resident", {
      p_resident_id: id,
      p_reason: "Asked to be forgotten",
      p_complaint_ids: [picked, elsewhere],
    });
    expect(error).toBeNull();

    const read = async (complaint: string) =>
      (
        await admin
          .from("complaints")
          .select("title, description, area")
          .eq("id", complaint)
          .single()
      ).data;
    expect(await read(picked)).toEqual({
      title: "[removed] shouts at night",
      description: "[removed] [removed] ([removed]) and Ravindra argue. Ask [removed]'s roommate.",
      area: "Outside [removed]'s room",
    });
    expect((await read(namesake))?.title).toBe("Ravi's fan");
    expect((await read(elsewhere))?.title).toBe("Ravi elsewhere");
    const { data: notes } = await admin
      .from("complaint_events")
      .select("note")
      .eq("complaint_id", picked)
      .not("note", "is", null);
    expect(notes!.map(({ note }) => note)).toContain("Spoke to [removed] today");
    // Outside an erasure, history still cannot be changed.
    const edit = await admin
      .from("complaint_events")
      .update({ note: "changed" })
      .eq("complaint_id", picked);
    expect(edit.error?.hint).toBe("history_immutable");
  });

  it("refuses a resident who has not left, staff, and other owners", async () => {
    const id = await resident({ status: "active" });
    const active = await owner.client.rpc("erase_resident", {
      p_resident_id: id,
      p_reason: "Too early to erase",
    });
    expect(active.error?.hint).toBe("resident_not_vacated");
    for (const client of [staff.client, otherOwner.client]) {
      const { error } = await client.rpc("erase_resident", {
        p_resident_id: id,
        p_reason: "Not allowed to do this",
      });
      expect(error?.code).toBe(PERMISSION_DENIED);
    }
  });

  it("still refuses an incomplete resident who was never erased", async () => {
    const { error } = await admin.from("residents").insert(residentRow(hostelId, { phone: null }));
    expect(error?.code).toBe("23514");
  });
});

describe("erasing a resident who reported problems", () => {
  const fees = feeFixtures(admin, () => owner);
  const ERASED = "Erased resident";

  /** A resident who reported a leak from their page, sent a photo and confirmed the fix. */
  async function reporter(fullName: string) {
    const residentId = await fees.resident(hostelId, { full_name: fullName });
    const allocationId = await fees.stay(
      hostelId,
      residentId,
      await fees.bed(hostelId),
      monthStart(-1),
    );
    const { data: token } = await staff.client.rpc("resident_link", { p_resident_id: residentId });
    const { data: category } = await admin
      .from("complaint_categories")
      .select("id")
      .eq("hostel_id", hostelId)
      .eq("name", "Plumbing")
      .single();
    const raised = await admin.rpc("resident_home_complain", {
      p_token: token as string,
      p_category_id: category!.id,
      p_description: "The tap leaks all night",
    });
    expect(raised.error).toBeNull();
    const complaintId = (raised.data as { id: string }).id;
    const attached = await admin.rpc("resident_home_attach", {
      p_token: token as string,
      p_complaint_id: complaintId,
      p_path: `${hostelId}/${complaintId}/tap.jpg`,
    });
    expect(attached.error).toBeNull();
    await staff.client.rpc("set_complaint_status", {
      p_complaint_id: complaintId,
      p_status: "resolved",
    });
    const confirmed = await admin.rpc("resident_home_respond", {
      p_token: token as string,
      p_complaint_id: complaintId,
      p_fixed: true,
      p_rating: 4,
      p_comment: `Thanks from ${fullName}, room changed my life`,
    });
    expect(confirmed.error).toBeNull();
    const vacated = await staff.client.rpc("vacate_allocation", {
      p_allocation_id: allocationId,
      p_move_out_date: daysFromToday(0),
      p_reason: "moved_out",
      p_mark_vacated: true,
    });
    expect(vacated.error).toBeNull();
    return { residentId, complaintId };
  }

  /** Everything about the complaint, as text, to search for the name. */
  async function complaintText(complaintId: string) {
    const [complaint, events, files] = await Promise.all([
      admin.from("complaints").select("*").eq("id", complaintId).single(),
      admin.from("complaint_events").select("*").eq("complaint_id", complaintId),
      admin.from("complaint_attachments").select("*").eq("complaint_id", complaintId),
    ]);
    return {
      complaint: complaint.data!,
      events: events.data!,
      files: files.data!,
      text: JSON.stringify([complaint.data, events.data, files.data]),
    };
  }

  it("removes their name from complaints, history and photos, even when read-only", async () => {
    const { residentId, complaintId } = await reporter("Lakshmi Devi");
    expect((await complaintText(complaintId)).text).toContain("Lakshmi Devi");

    // Erasure must work in read-only mode, scrub included.
    const ended = (at: Date | null) =>
      admin
        .from("subscriptions")
        .update({ trial_ends_at: at?.toISOString() ?? null })
        .eq("owner_id", owner.id)
        .select("trial_ends_at");
    const { data: before } = await admin
      .from("subscriptions")
      .select("trial_ends_at")
      .eq("owner_id", owner.id)
      .single();
    const wasFree = await setFreeForAll(admin, false);
    await ended(new Date(Date.now() - 3_600_000));
    try {
      const write = await owner.client.from("hostels").update({ floors: 4 }).eq("id", hostelId);
      expect(write.error?.hint).toBe("account_read_only");
      const { error } = await owner.client.rpc("erase_resident", {
        p_resident_id: residentId,
        p_reason: "Asked to be forgotten",
      });
      expect(error).toBeNull();
    } finally {
      await setFreeForAll(admin, wasFree);
      await ended(before?.trial_ends_at ? new Date(before.trial_ends_at) : null);
    }

    const after = await complaintText(complaintId);
    expect(after.text).not.toContain("Lakshmi");
    expect(after.complaint).toMatchObject({
      raised_by_name: ERASED,
      resident_feedback: null,
      resident_rating: 4,
      // What was wrong stays: the hostel needs the repair record.
      description: "The tap leaks all night",
    });
    expect(after.files.map((file) => file.uploaded_by_name)).toEqual([ERASED]);
    expect(after.events.find((event) => event.kind === "confirmed")?.note).toBe("4 out of 5");
    // Staff still appear by name.
    expect(after.events.map((event) => event.actor_name)).toContain("Test User");

    // Residents erased before the fix are scrubbed by the same function the
    // migration runs for them: put the old name back, then run it.
    await sql.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update public.complaints
                  set raised_by_name = 'Lakshmi Devi (resident)', resident_feedback = 'Lakshmi again'
                where id = ${complaintId}`;
      await tx`update public.complaint_events set actor_name = 'Lakshmi Devi (resident)'
                where complaint_id = ${complaintId} and actor_name = ${ERASED}`;
      await tx`update public.complaint_attachments set uploaded_by_name = 'Lakshmi Devi (resident)'
                where complaint_id = ${complaintId}`;
    });
    expect((await complaintText(complaintId)).text).toContain("Lakshmi");
    await sql`select private.scrub_erased_resident(${residentId})`;
    expect((await complaintText(complaintId)).text).not.toContain("Lakshmi");
  });

  it("removes the emails to the owner that named them", async () => {
    await owner.client
      .from("message_settings")
      .upsert({ hostel_id: hostelId, owner_stay_emails: true });
    const { residentId } = await reporter("Meena Kumari");
    const named = async () =>
      (
        await admin
          .from("email_outbox")
          .select("id")
          .eq("to_email", owner.email)
          .like("body", "Meena Kumari%")
      ).data!.length;
    // One for the bed given and one for the bed left.
    expect(await named()).toBe(2);
    const { error } = await owner.client.rpc("erase_resident", {
      p_resident_id: residentId,
      p_reason: "Asked to be forgotten",
    });
    expect(error).toBeNull();
    expect(await named()).toBe(0);
  });

  it("lets an account named on an erased resident be deleted", async () => {
    const leaving = await createUser({ profile: { role: "staff", hostel_id: hostelId } });
    const id = await resident({ status: "notice" });
    const moved = await leaving.client
      .from("residents")
      .update({ status: "vacated" })
      .eq("id", id)
      .select("status_changed_by")
      .single();
    expect(moved.data?.status_changed_by).toBe(leaving.id);
    await owner.client.rpc("erase_resident", {
      p_resident_id: id,
      p_reason: "Asked to be forgotten",
    });

    const { error } = await admin.auth.admin.deleteUser(leaving.id);
    expect(error).toBeNull();
    const { data } = await admin
      .from("residents")
      .select("full_name, status_changed_by, erased_at")
      .eq("id", id)
      .single();
    expect(data).toMatchObject({ full_name: ERASED, status_changed_by: null });
    expect(data!.erased_at).not.toBeNull();

    // Every other change is still refused.
    const edit = await admin.from("residents").update({ notes: "back" }).eq("id", id);
    expect(edit.error?.hint).toBe("resident_erased");
  });
});

describe("account closure", () => {
  it("is scheduled after the notice period, once, can be cancelled, and is seen by admins", async () => {
    const leaving = await createUser();
    const { data: due, error } = await leaving.client.rpc("request_account_closure", {
      p_reason: "Selling the hostel",
    });
    expect(error).toBeNull();
    const expected = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    expect([expected, new Date(Date.now() + 31 * 86_400_000).toISOString().slice(0, 10)]).toContain(
      due,
    );

    const twice = await leaving.client.rpc("request_account_closure", {});
    expect(twice.error?.hint).toBe("closure_scheduled");
    expect((await staff.client.rpc("request_account_closure", {})).error?.code).toBe(
      PERMISSION_DENIED,
    );

    const platformAdmin = await createUser({ profile: { role: "platform_admin" } });
    await enrolTotp(platformAdmin.client);
    const list = await platformAdmin.client.rpc("admin_data_requests", {});
    const rows = (list.data as { rows: { owner_id: string; status: string }[] }).rows;
    expect(rows).toContainEqual(
      expect.objectContaining({ owner_id: leaving.id, status: "scheduled" }),
    );
    expect((await owner.client.rpc("admin_data_requests", {})).error?.code).toBe(PERMISSION_DENIED);

    await leaving.client.rpc("cancel_account_closure");
    const { data: after } = await leaving.client
      .from("data_requests")
      .select("status")
      .eq("kind", "account_closure");
    expect(after).toEqual([{ status: "cancelled" }]);
  });
});
