"use server";

import { revalidatePath } from "next/cache";

import { actionContext } from "@/lib/actions";
import { unexpectedFailure } from "@/lib/request-context";
import { protectIdProof } from "@/lib/residents/id-proof";
import { formFailure, formSuccess, type FormState } from "@/lib/validation";

import { readResidents, readRooms } from "./rows";

const MAX_BYTES = 1024 * 1024;

async function fileText(formData: FormData): Promise<{ text: string } | { error: string }> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a CSV file" };
  if (file.size > MAX_BYTES) return { error: "The file is larger than 1 MB" };
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()) };
  } catch {
    return { error: "This is not a CSV file. In Excel, choose Save As, then CSV UTF-8" };
  }
}

const fileFailure = (errors: string[]) => formFailure(undefined, undefined, { file: errors });

/** The database refused one line, and with it the whole file. */
function importFailure(
  action: string,
  error: { hint?: string | null; message: string },
): FormState | Promise<FormState> {
  return error.hint === "import_row"
    ? fileFailure([error.message])
    : unexpectedFailure(action, error);
}

export async function importRooms(_previous: FormState, formData: FormData): Promise<FormState> {
  const context = await actionContext(["owner"]);
  if (!context.ok) return context.state;
  const file = await fileText(formData);
  if ("error" in file) return fileFailure([file.error]);
  const parsed = readRooms(file.text);
  if (!parsed.ok) return fileFailure(parsed.errors);

  const { data, error } = await context.supabase.rpc("import_rooms", {
    p_hostel_id: context.hostel.id,
    p_rows: parsed.rows,
  });
  if (error) return importFailure("importRooms", error);
  revalidatePath("/rooms", "layout");
  revalidatePath("/dashboard");
  return formSuccess(`${data} ${data === 1 ? "room" : "rooms"} added with their beds.`);
}

export async function importResidents(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const context = await actionContext(["owner"]);
  if (!context.ok) return context.state;
  const file = await fileText(formData);
  if ("error" in file) return fileFailure([file.error]);
  const parsed = readResidents(file.text);
  if (!parsed.ok) return fileFailure(parsed.errors);

  const { data, error } = await context.supabase.rpc("import_residents", {
    p_hostel_id: context.hostel.id,
    // The full ID number stops here: only its fingerprint is sent on.
    p_rows: parsed.rows.map(({ id_proof_type, id_proof_number, ...row }) => ({
      ...row,
      ...(id_proof_type && id_proof_number && protectIdProof(id_proof_type, id_proof_number)),
    })),
  });
  if (error) return importFailure("importResidents", error);
  const { residents, stays } = data as { residents: number; stays: number };
  revalidatePath("/residents", "layout");
  revalidatePath("/rooms", "layout");
  revalidatePath("/occupancy");
  revalidatePath("/dashboard");
  return formSuccess(
    `${residents} ${residents === 1 ? "resident" : "residents"} added, ${stays} with a bed.`,
  );
}
