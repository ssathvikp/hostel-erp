import { detectComplaintFileType } from "@/lib/complaints/file-type";
import { detectIdProofType } from "@/lib/residents/file-type";

import { NOTICE_FILE_MAX_BYTES } from "./options";

/**
 * Checks a notice's photo or PDF by its first bytes, as with every other
 * upload: the declared type and name are the uploader's to choose.
 */
export function checkNoticeFile(
  bytes: Uint8Array,
): { ok: true; mime: string; ext: string } | { ok: false; error: string } {
  const pdf = detectIdProofType(bytes.subarray(0, 8));
  const photo = detectComplaintFileType(bytes.subarray(0, 12));
  const type = pdf?.ext === "pdf" ? pdf : photo?.kind === "photo" ? photo : null;
  if (!type) return { ok: false, error: "Upload a PDF, JPG, PNG or WebP file" };
  if (bytes.length > NOTICE_FILE_MAX_BYTES) {
    return { ok: false, error: "The file must be 4 MB or smaller" };
  }
  return { ok: true, mime: type.mime, ext: type.ext };
}
