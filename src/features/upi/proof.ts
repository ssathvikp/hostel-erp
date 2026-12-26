import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { checkComplaintFile, type ComplaintFileType } from "@/lib/complaints/file-type";
import { logUnexpected } from "@/lib/request-context";
import type { createAdminClient } from "@/lib/supabase/admin";

export const PROOF_BUCKET = "payment-proofs";

export interface CheckedProof {
  bytes: Uint8Array;
  type: ComplaintFileType;
}

/** Checks the screenshot on the form, if there is one, before anything is saved. */
export async function checkProof(
  formData: FormData,
): Promise<{ ok: true; proof: CheckedProof | null } | { ok: false; error: string }> {
  const file = formData.get("proof");
  if (!(file instanceof File) || file.size === 0) return { ok: true, proof: null };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const result = checkComplaintFile(bytes, { photosOnly: true });
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, proof: { bytes, type: result.type } };
}

/** Stores the screenshot of a claim already made. A failure never loses the claim. */
export async function saveProof(
  admin: ReturnType<typeof createAdminClient>,
  token: string,
  claim: { id: string; hostel_id: string },
  proof: CheckedProof,
): Promise<boolean> {
  const path = `${claim.hostel_id}/${claim.id}/${randomUUID()}.${proof.type.ext}`;
  const upload = await admin.storage
    .from(PROOF_BUCKET)
    .upload(path, proof.bytes, { contentType: proof.type.mime, upsert: false });
  if (upload.error) {
    await logUnexpected("upiProof:upload", upload.error);
    return false;
  }
  const { error } = await admin.rpc("resident_home_claim_proof", {
    p_token: token,
    p_claim_id: claim.id,
    p_path: path,
    p_sha256: createHash("sha256").update(proof.bytes).digest("hex"),
  });
  if (error) {
    await admin.storage.from(PROOF_BUCKET).remove([path]);
    await logUnexpected("upiProof:attach", error);
    return false;
  }
  return true;
}
