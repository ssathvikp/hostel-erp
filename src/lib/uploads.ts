/**
 * The most a file sent through a server action can be. Vercel refuses any
 * request over 4.5 MB, so this leaves room for the form's other fields.
 * Larger files (complaint videos) go from the browser straight to Storage.
 */
export const FORM_FILE_MAX_BYTES = 4 * 1024 * 1024;
