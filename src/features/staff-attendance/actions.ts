"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { actionContext, ruleFailure } from "@/lib/actions";
import {
  formFailure,
  formSuccess,
  isoDate,
  uuid,
  validateFormData,
  type FormState,
} from "@/lib/validation";

import { ATTENDANCE_STATUSES } from "./options";

const RULES: Record<string, string> = {
  account_read_only: "This account is read-only until its subscription is paid.",
  attendance_future: "A future day cannot be marked.",
  attendance_too_old: "You can mark today and yesterday. Ask the owner to change an older day.",
  attendance_empty: "Mark at least one person first.",
  attendance_person:
    "The staff list has changed: someone here was not employed that day. Refresh the page.",
};

const marksSchema = z.record(
  uuid("Staff member"),
  z.object({ status: z.enum(ATTENDANCE_STATUSES), note: z.string().trim().max(200) }),
);

/** Fields named `<prefix><id>`, by id. */
function byId(formData: FormData, prefix: string): Map<string, string> {
  return new Map(
    [...formData].flatMap(([name, value]) =>
      name.startsWith(prefix) && typeof value === "string"
        ? [[name.slice(prefix.length), value] as const]
        : [],
    ),
  );
}

export async function markStaff(_previous: FormState, formData: FormData): Promise<FormState> {
  const context = await actionContext(["owner", "staff"]);
  if (!context.ok) return context.state;
  const day = validateFormData(z.object({ day: isoDate("Day") }), formData);
  const statuses = byId(formData, "mark-");
  const notes = byId(formData, "note-");
  if ([...notes].some(([id, note]) => note.trim() && !statuses.has(id))) {
    return formFailure("Choose Present, Absent or another mark for everyone who has a note.");
  }
  const marks = marksSchema.safeParse(
    Object.fromEntries(
      [...statuses].map(([id, status]) => [id, { status, note: notes.get(id) ?? "" }]),
    ),
  );
  if (!day.ok || !marks.success) return formFailure("Refresh the page and try again.");

  const { data, error } = await context.supabase.rpc("mark_staff_attendance", {
    p_hostel_id: context.hostel.id,
    p_day: day.data.day,
    p_marks: marks.data,
  });
  if (error) return ruleFailure("markStaff", error, RULES);
  revalidatePath("/staff-attendance", "layout");
  revalidatePath("/dashboard");
  return formSuccess(`Saved for ${data} ${data === 1 ? "person" : "people"}.`);
}
