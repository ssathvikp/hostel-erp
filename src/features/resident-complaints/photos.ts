import "server-only";

import { randomUUID } from "node:crypto";

import type { PostgrestError } from "@supabase/supabase-js";

import { checkComplaintFile, type ComplaintFileType } from "@/lib/complaints/file-type";
import { logUnexpected } from "@/lib/request-context";
import type { createAdminClient } from "@/lib/supabase/admin";

const BUCKET = "complaint-files";
const MAX_PHOTOS = 5;

export interface CheckedPhoto {
  bytes: Uint8Array;
  type: ComplaintFileType;
}

/** Checks the photos on a resident's form before anything is saved. */
export async function checkPhotos(
  formData: FormData,
): Promise<{ ok: true; photos: CheckedPhoto[] } | { ok: false; error: string }> {
  const files = formData
    .getAll("photos")
    .filter((file): file is File => file instanceof File && file.size > 0);
  if (files.length > MAX_PHOTOS) return { ok: false, error: `Add at most ${MAX_PHOTOS} photos` };
  const photos: CheckedPhoto[] = [];
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = checkComplaintFile(bytes, { photosOnly: true });
    if (!result.ok) return { ok: false, error: result.error };
    photos.push({ bytes, type: result.type });
  }
  return { ok: true, photos };
}

/**
 * Stores photos for a complaint that is already raised. A photo that fails
 * is logged and skipped: losing one must not lose the complaint. Returns how
 * many were saved.
 */
export async function savePhotos(
  admin: ReturnType<typeof createAdminClient>,
  complaint: { id: string; hostelId: string },
  photos: readonly CheckedPhoto[],
  record: (path: string) => PromiseLike<{ error: PostgrestError | null }>,
): Promise<number> {
  let saved = 0;
  for (const photo of photos) {
    const path = `${complaint.hostelId}/${complaint.id}/${randomUUID()}.${photo.type.ext}`;
    const upload = await admin.storage
      .from(BUCKET)
      .upload(path, photo.bytes, { contentType: photo.type.mime, upsert: false });
    if (upload.error) {
      await logUnexpected("residentPhotos:upload", upload.error);
      continue;
    }
    const recorded = await record(path);
    if (recorded.error) {
      await admin.storage.from(BUCKET).remove([path]);
      await logUnexpected("residentPhotos:attach", recorded.error);
      continue;
    }
    saved += 1;
  }
  return saved;
}
