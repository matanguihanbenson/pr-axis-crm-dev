/**
 * RFC 4180 parsing: quoted fields may hold commas, quotes (doubled) and
 * newlines. A spreadsheet export is the normal input, so the parser accepts
 * both CRLF and LF and ignores a trailing blank line.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
}

/** Quotes a cell only when it needs it, so a template stays readable. */
export function toCsv(rows: Array<Array<string | number | null | undefined>>): string {
  return rows
    .map((row) =>
      row
        .map((value) => {
          const text = value === null || value === undefined ? "" : String(value);
          return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
        })
        .join(","),
    )
    .join("\r\n");
}

export const CSV_BOM = "\uFEFF";

/**
 * One cell of a download. A leading =, +, - or @ becomes text so a
 * spreadsheet cannot run it, then commas, quotes and line breaks are quoted
 * under RFC 4180.
 */
export function escapeDownloadCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** A spreadsheet download: UTF-8 byte order mark, plain headers, one record per row. */
export function toDownloadCsv(
  headers: readonly string[],
  rows: Array<Array<string | number | null | undefined>>,
): string {
  const lines = [
    headers.map((header) => escapeDownloadCsvCell(header)).join(","),
    ...rows.map((row) => row.map((cell) => escapeDownloadCsvCell(cell)).join(",")),
  ];
  return `${CSV_BOM}${lines.join("\r\n")}`;
}
