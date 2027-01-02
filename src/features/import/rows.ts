import { z } from "zod";

import { parseCsv } from "@/lib/csv";
import {
  integer,
  optional,
  requiredText,
  rupees,
  validate,
  type FieldErrors,
} from "@/lib/validation";
import {
  importedIdProofSchema,
  MAX_BEDS_PER_ROOM,
  residentSchema,
  roomNumber,
} from "@/lib/validation/schemas";
import type { SharingType } from "@/types";

export const MAX_IMPORT_ROWS = 500;
const MAX_ERRORS_SHOWN = 20;

/** The columns of each file, in the order the template has them. */
export const ROOM_COLUMNS = ["room_number", "floor", "beds"] as const;
export const RESIDENT_COLUMNS = [
  "full_name",
  "phone",
  "gender",
  "dob",
  "permanent_address",
  "joining_date",
  "room_number",
  "bed",
  "rent",
  "alt_phone",
  "email",
  "guardian_name",
  "guardian_phone",
  "notes",
] as const;

/** No longer in the template, but files that have them still import. */
const ID_PROOF_COLUMNS: readonly string[] = ["id_proof_type", "id_proof_number"];

const ROOM_REQUIRED: readonly string[] = ROOM_COLUMNS;
const RESIDENT_REQUIRED: readonly string[] = RESIDENT_COLUMNS.slice(0, 6);

export type Parsed<T> =
  { ok: true; rows: (T & { line: number })[] } | { ok: false; errors: string[] };

const roomRow = z
  .object({
    room_number: roomNumber,
    floor: integer("Floor", 0, 100),
    beds: integer("Beds", 1, MAX_BEDS_PER_ROOM),
  })
  .transform(({ room_number, floor, beds }) => ({
    room_number,
    floor,
    capacity: beds,
    sharing_type: (["single", "double", "triple"][beds - 1] ?? "four_plus") as SharingType,
  }));

const stayRow = z
  .object({
    room_number: optional(roomNumber),
    bed: optional(requiredText("Bed", 20)),
    rent: optional(rupees("Rent")),
  })
  .refine((stay) => stay.room_number !== null || (stay.bed === null && stay.rent === null), {
    error: "Give the room number too",
    path: ["room_number"],
  });

/** "D/M/YYYY", as Excel writes Indian dates, to the YYYY-MM-DD the app uses. */
export function normaliseDate(value: string): string {
  const match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value);
  return match ? `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}` : value;
}

/** "Driving licence" and "driving_licence" name the same choice. */
const choice = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

/** Splits a file into named cells, or says what is wrong with its shape. */
function table(
  text: string,
  known: readonly string[],
  required: readonly string[],
): Parsed<{ cells: Record<string, string> }> {
  const parsed = parseCsv(text);
  if (!parsed) return { ok: false, errors: ["The file has a quote mark that is never closed."] };
  const [header, ...body] = parsed;
  if (!header) return { ok: false, errors: ["The file is empty."] };
  const names = header.cells.map(choice);
  const missing = required.filter((name) => !names.includes(name));
  if (missing.length > 0) {
    return { ok: false, errors: [`The first line has no column named: ${missing.join(", ")}.`] };
  }
  const unknown = names.filter((name) => name !== "" && !known.includes(name));
  if (unknown.length > 0) {
    return { ok: false, errors: [`These columns are not in the template: ${unknown.join(", ")}.`] };
  }
  const repeated = names.filter((name, i) => name !== "" && names.indexOf(name) !== i);
  if (repeated.length > 0) {
    return { ok: false, errors: [`These columns appear twice: ${repeated.join(", ")}.`] };
  }
  if (body.length === 0) return { ok: false, errors: ["The file has no rows under its headings."] };
  if (body.length > MAX_IMPORT_ROWS) {
    return {
      ok: false,
      errors: [`The file has ${body.length} rows. Import at most ${MAX_IMPORT_ROWS} at a time.`],
    };
  }
  return {
    ok: true,
    rows: body.map((row) => ({
      line: row.line,
      cells: Object.fromEntries(names.map((name, i) => [name, row.cells[i] ?? ""])),
    })),
  };
}

/** Checks every row, so one upload names every mistake rather than the first. */
function readRows<T extends object>(
  source: Parsed<{ cells: Record<string, string> }>,
  read: (cells: Record<string, string>) => { row?: T; fieldErrors: FieldErrors },
): Parsed<T> {
  if (!source.ok) return source;
  const rows: (T & { line: number })[] = [];
  const errors: string[] = [];
  for (const { line, cells } of source.rows) {
    const { row, fieldErrors } = read(cells);
    if (row) rows.push({ ...row, line });
    else errors.push(`Line ${line}: ${Object.values(fieldErrors).flat().join("; ")}`);
  }
  if (errors.length === 0) return { ok: true, rows };
  const more = errors.length - MAX_ERRORS_SHOWN;
  return {
    ok: false,
    errors:
      more > 0
        ? [...errors.slice(0, MAX_ERRORS_SHOWN), `${more} more lines have mistakes.`]
        : errors,
  };
}

export function readRooms(text: string) {
  return readRows(table(text, ROOM_COLUMNS, ROOM_REQUIRED), (cells) => {
    const result = validate(roomRow, cells);
    return result.ok ? { row: result.data, fieldErrors: {} } : { fieldErrors: result.fieldErrors };
  });
}

export function readResidents(text: string) {
  const known = [...RESIDENT_COLUMNS, ...ID_PROOF_COLUMNS];
  return readRows(table(text, known, RESIDENT_REQUIRED), (cells) => {
    const person = validate(residentSchema, {
      ...cells,
      gender: choice(cells.gender),
      dob: normaliseDate(cells.dob),
      joining_date: normaliseDate(cells.joining_date),
    });
    const stay = validate(stayRow, cells);
    const idProof = validate(importedIdProofSchema, {
      id_proof_type: choice(cells.id_proof_type ?? ""),
      id_proof_number: cells.id_proof_number,
    });
    if (person.ok && stay.ok && idProof.ok) {
      return { row: { ...person.data, ...stay.data, ...idProof.data }, fieldErrors: {} };
    }
    return {
      fieldErrors: {
        ...(person.ok ? {} : person.fieldErrors),
        ...(stay.ok ? {} : stay.fieldErrors),
        ...(idProof.ok ? {} : idProof.fieldErrors),
      },
    };
  });
}
