import "server-only";

import { randomUUID } from "node:crypto";

import { checkComplaintFile, type ComplaintFileType } from "@/lib/complaints/file-type";
import { logUnexpected } from "@/lib/request-context";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";

import type { Audience, ConversationMessage } from "./options";

const BUCKET = "message-photos";
const LINK_SECONDS = 60 * 60;

type Admin = ReturnType<typeof createAdminClient>;

export interface CheckedPhoto {
  bytes: Uint8Array;
  type: ComplaintFileType;
}

/** Checks the photo on the form, if there is one, before anything is saved. */
export async function checkPhoto(
  formData: FormData,
): Promise<{ ok: true; photo: CheckedPhoto | null } | { ok: false; error: string }> {
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) return { ok: true, photo: null };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const result = checkComplaintFile(bytes, { photosOnly: true });
  return result.ok
    ? { ok: true, photo: { bytes, type: result.type } }
    : { ok: false, error: result.error };
}

/** Stores the photo of a message already sent. A failure never loses the message. */
export async function savePhoto(
  admin: Admin,
  message: { message_id: string; hostel_id: string; audience: Audience },
  photo: CheckedPhoto,
  /** Ties the stored file to the message, checked by the database. */
  attach: (path: string) => PromiseLike<{ error: { message: string } | null }>,
): Promise<boolean> {
  // The audience is in the path: the storage policy reads it from there.
  const folder = `${message.hostel_id}/${message.audience}/${message.message_id}`;
  const path = `${folder}/${randomUUID()}.${photo.type.ext}`;
  const upload = await admin.storage
    .from(BUCKET)
    .upload(path, photo.bytes, { contentType: photo.type.mime, upsert: false });
  if (upload.error) {
    await logUnexpected("messagePhoto:upload", upload.error);
    return false;
  }
  const { error } = await attach(path);
  if (error) {
    await admin.storage.from(BUCKET).remove([path]);
    await logUnexpected("messagePhoto:attach", error);
    return false;
  }
  return true;
}

export interface MessageRow {
  id: string;
  sender: string;
  sender_name: string | null;
  body: string;
  photo_path: string | null;
  created_at: string;
}

/** Messages as the page shows them, with links to their photos. */
export async function withPhotoLinks(
  storage: Admin["storage"] | Awaited<ReturnType<typeof createClient>>["storage"],
  rows: readonly MessageRow[],
): Promise<ConversationMessage[]> {
  const paths = rows.flatMap((row) => (row.photo_path ? [row.photo_path] : []));
  const signed =
    paths.length > 0 ? await storage.from(BUCKET).createSignedUrls(paths, LINK_SECONDS) : null;
  if (signed?.error) throw signed.error;
  const urls = new Map(signed?.data?.map((file) => [file.path, file.signedUrl]));
  return rows.map((row) => ({
    id: row.id,
    sender: row.sender === "resident" ? "resident" : "hostel",
    senderName: row.sender_name,
    body: row.body,
    photoUrl: row.photo_path ? (urls.get(row.photo_path) ?? null) : null,
    createdAt: row.created_at,
  }));
}
