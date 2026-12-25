/**
 * Shrinks a photo in the browser before it is uploaded (E15-T5): phone
 * photos are often 4-8 MB, which wastes storage and a resident's or
 * worker's mobile data. Anything that is not a large image is returned as
 * it is; the server still checks the real type and size.
 */

import { FORM_FILE_MAX_BYTES } from "@/lib/uploads";

export const MAX_DIMENSION = 1600;
const QUALITY = 0.82;
/** For when several photos together are still too much for one request. */
const SMALLER = { max: 1200, quality: 0.7 };
const SMALL_ENOUGH = 600 * 1024;

/** The longest side scaled to `max`, keeping the aspect ratio. */
export function fitWithin(width: number, height: number, max = MAX_DIMENSION) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export async function shrinkImage(
  file: File,
  { max = MAX_DIMENSION, quality = QUALITY, over = SMALL_ENOUGH } = {},
): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size <= over) return file;
  if (typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const size = fitWithin(bitmap.width, bitmap.height, max);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  }
}

const totalSize = (files: readonly File[]) => files.reduce((sum, file) => sum + file.size, 0);

/**
 * For a file input's change event: replaces its photos with shrunken
 * copies, so the form submits the small versions. The form cannot be sent
 * until that is done, and files that still would not fit in one request are
 * taken out with a message, rather than failing after the form is filled in.
 */
export async function shrinkInputFiles(
  input: HTMLInputElement,
  { limit = FORM_FILE_MAX_BYTES }: { limit?: number } = {},
): Promise<void> {
  input.setCustomValidity("");
  const files = Array.from(input.files ?? []);
  if (files.length === 0 || typeof DataTransfer === "undefined") return;

  const buttons = Array.from(
    input.form?.querySelectorAll<HTMLButtonElement>('button[type="submit"]:enabled') ?? [],
  );
  for (const button of buttons) button.disabled = true;
  try {
    let shrunk = await Promise.all(files.map((file) => shrinkImage(file)));
    if (totalSize(shrunk) > limit) {
      shrunk = await Promise.all(
        shrunk.map((file) => shrinkImage(file, { ...SMALLER, over: limit / shrunk.length })),
      );
    }
    if (totalSize(shrunk) > limit) {
      input.value = "";
      input.setCustomValidity(
        `Too large. Choose files of ${Math.floor(limit / 1024 / 1024)} MB or less in total.`,
      );
      input.reportValidity();
      return;
    }
    if (shrunk.every((file, i) => file === files[i])) return;
    const transfer = new DataTransfer();
    for (const file of shrunk) transfer.items.add(file);
    input.files = transfer.files;
  } finally {
    for (const button of buttons) button.disabled = false;
  }
}
