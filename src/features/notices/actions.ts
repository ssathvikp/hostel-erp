"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";

import { notifyResidents } from "@/features/push/send";
import { AuthorizationError } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/session";
import { getHostelContext } from "@/lib/hostels/active";
import { logUnexpected, unexpectedFailure } from "@/lib/request-context";
import { createClient } from "@/lib/supabase/server";
import {
  formFailure,
  formSuccess,
  formValues,
  isoDate,
  optional,
  requiredText,
  todayIst,
  uuid,
  validateFormData,
  type FormState,
} from "@/lib/validation";

import { checkNoticeFile } from "./file";
import { lastDay, NOTICE_BUCKET, NOTICE_KINDS, NOTICE_STAYS } from "./options";

const NOT_FOUND = "This notice could not be found. Refresh the page.";

async function ownerOnly(): Promise<FormState | null> {
  try {
    await requireRole(["owner"]);
    return null;
  } catch (error) {
    if (error instanceof AuthorizationError) return formFailure(error.message);
    throw error;
  }
}

const noticeSchema = z.object({
  kind: z.enum(NOTICE_KINDS, { error: "Choose what this is" }),
  title: requiredText("Title", 120),
  body: optional(z.string().trim().max(4000, { error: "Keep it under 4000 characters" })),
  pinned: z.enum(["on"]).optional(),
  stay: z.enum(NOTICE_STAYS, { error: "Choose how long it stays" }),
  show_until: optional(isoDate("Last day")),
});

/** Puts a message, menu or file on the board for every resident of the hostel. */
export async function postNotice(_previous: FormState, formData: FormData): Promise<FormState> {
  const denied = await ownerOnly();
  if (denied) return denied;
  const values = formValues(formData, ["kind", "title", "body", "pinned", "stay", "show_until"]);
  const parsed = validateFormData(noticeSchema, formData);
  if (!parsed.ok) return formFailure(undefined, values, parsed.fieldErrors);
  const { kind, title, body, pinned, stay, show_until } = parsed.data;
  if (stay === "date" && !show_until) {
    return formFailure(undefined, values, { show_until: ["Choose the last day"] });
  }
  if (stay === "date" && show_until && show_until < todayIst()) {
    return formFailure(undefined, values, { show_until: ["Choose today or a later day"] });
  }
  const { active } = await getHostelContext();
  if (!active) return formFailure("Finish setting up your hostel first.", values);

  const file = formData.get("file");
  const hasFile = file instanceof File && file.size > 0;
  if (!body && !hasFile) {
    return formFailure(undefined, values, { body: ["Write a message, or add a photo or PDF"] });
  }

  const supabase = await createClient();
  let path: string | null = null;
  if (hasFile) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const checked = checkNoticeFile(bytes);
    if (!checked.ok) return formFailure(undefined, values, { file: [checked.error] });
    path = `${active.id}/${randomUUID()}.${checked.ext}`;
    const { error } = await supabase.storage
      .from(NOTICE_BUCKET)
      .upload(path, bytes, { contentType: checked.mime, upsert: false });
    if (error) {
      await logUnexpected("postNotice:upload", error);
      return formFailure("The file could not be uploaded. Try again.", values);
    }
  }

  const { error } = await supabase.from("hostel_notices").insert({
    hostel_id: active.id,
    kind,
    title,
    body: body ?? null,
    file_path: path,
    pinned: pinned === "on",
    show_until: lastDay(stay, todayIst(), show_until),
  });
  if (error) {
    if (path) await supabase.storage.from(NOTICE_BUCKET).remove([path]);
    if (error.hint === "account_read_only") return formFailure(error.message, values);
    return unexpectedFailure("postNotice", error, values);
  }
  after(() => notifyResidents(active.id, kind === "menu" ? "menu" : "notice"));
  revalidatePath("/notices");
  return formSuccess("Posted. Residents see it on their page now.");
}

const noticeIdSchema = z.object({ id: uuid("Notice") });

async function changeNotice(
  action: string,
  formData: FormData,
  change: { pinned: boolean } | { removed_at: string; file_path: null },
): Promise<FormState> {
  const denied = await ownerOnly();
  if (denied) return denied;
  const parsed = validateFormData(noticeIdSchema, formData);
  const { active } = await getHostelContext();
  if (!parsed.ok || !active) return formFailure(NOT_FOUND);

  const supabase = await createClient();
  const { data: before, error: readError } = await supabase
    .from("hostel_notices")
    .select("file_path")
    .eq("id", parsed.data.id)
    .eq("hostel_id", active.id)
    .is("removed_at", null)
    .maybeSingle();
  if (readError) return unexpectedFailure(action, readError);
  if (!before) return formFailure(NOT_FOUND);

  const { error } = await supabase
    .from("hostel_notices")
    .update(change)
    .eq("id", parsed.data.id)
    .eq("hostel_id", active.id);
  if (error) {
    if (error.hint === "account_read_only") return formFailure(error.message);
    return unexpectedFailure(action, error);
  }
  if ("removed_at" in change && before.file_path) {
    const { error: fileError } = await supabase.storage
      .from(NOTICE_BUCKET)
      .remove([before.file_path]);
    // The notice is already off the board; a leftover file is unreachable.
    if (fileError) await logUnexpected(`${action}:file`, fileError);
  }
  revalidatePath("/notices");
  return formSuccess();
}

/** Takes a notice off the board and deletes its file. */
export async function removeNotice(_previous: FormState, formData: FormData): Promise<FormState> {
  return changeNotice("removeNotice", formData, {
    removed_at: new Date().toISOString(),
    file_path: null,
  });
}

export async function pinNotice(_previous: FormState, formData: FormData): Promise<FormState> {
  return changeNotice("pinNotice", formData, { pinned: formData.get("pinned") === "true" });
}
