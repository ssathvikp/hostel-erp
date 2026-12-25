/** Reading and writing CSV files, as Excel and Google Sheets save them. */

/**
 * Text a spreadsheet would run as a formula gets a leading apostrophe.
 * Plain numbers, negative ones included, are left alone.
 */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) && !/^-?\d+(\.\d+)?$/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function toCsv(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => row.map(cell).join(",") + "\r\n").join("");
}

export interface CsvRow {
  /** The line of the file the row starts on, counting from 1. */
  line: number;
  cells: string[];
}

/** Parses RFC 4180 CSV. Blank rows are dropped; an unclosed quote is null. */
export function parseCsv(text: string): CsvRow[] | null {
  const rows: CsvRow[] = [];
  let line = 1;
  let row: CsvRow = { line, cells: [] };
  let value = "";
  let quoted = false;
  // toCsv's guard against formulas is undone, so its own files read back.
  const clean = (text: string) => text.trim().replace(/^'(?=[=+\-@])/, "");
  const endRow = () => {
    row.cells.push(clean(value));
    value = "";
    if (row.cells.some((item) => item !== "")) rows.push(row);
  };

  const source = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (char === "\n") line += 1;
    if (quoted) {
      if (char !== '"') value += char;
      else if (source[i + 1] === '"') {
        value += '"';
        i += 1;
      } else quoted = false;
    } else if (char === '"' && value.trim() === "") {
      value = "";
      quoted = true;
    } else if (char === ",") {
      row.cells.push(clean(value));
      value = "";
    } else if (char === "\n") {
      endRow();
      row = { line, cells: [] };
    } else value += char;
  }
  if (quoted) return null;
  endRow();
  return rows;
}
