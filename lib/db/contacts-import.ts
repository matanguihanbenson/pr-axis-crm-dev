import type { SupabaseClient } from "@supabase/supabase-js";
import { createCompany } from "./companies";
import {
  emailKey,
  lookupPersonIndex,
  phoneKey,
  readPeopleIndex,
  type PeopleIndex,
  type PersonMatch,
} from "./contacts";
import { query, type Result } from "./result";

export type ImportRefusal =
  | { code: "CRM_IMPORT_EMPTY" }
  | { code: "CRM_IMPORT_NO_NAME"; headers: string[] }
  | { code: "CRM_IMPORT_TOO_MANY"; found: number; limit: number };

export type ImportFile = {
  headers: string[];
  rows: string[][];
};

export const IMPORT_ROW_LIMIT = 2000;

/** The one sentence a refused file shows, so the screen and the action agree. */
export function refusalSentence(refusal: ImportRefusal): string {
  if (refusal.code === "CRM_IMPORT_NO_NAME") {
    return "This file has no name column. Choose the column with the person's name.";
  }
  if (refusal.code === "CRM_IMPORT_TOO_MANY") {
    return `This file has ${refusal.found.toLocaleString("en-US")} rows. A file can hold ${IMPORT_ROW_LIMIT.toLocaleString("en-US")} rows at most. Split the file and import the parts.`;
  }
  return "This file has no rows. Paste the list or choose another file.";
}

/** "Name, phone, email" in a header row, read as column names. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") {
      cell += char;
    }
  }
  row.push(cell);
  rows.push(row);

  return rows
    .map((values) => values.map((value) => value.trim()))
    .filter((values) => values.some((value) => value !== ""));
}

export type ImportRead =
  | { ok: true; data: ImportFile }
  | { ok: false; refusal: ImportRefusal };

export function readImportFile(text: string): ImportRead {
  const [head, ...body] = parseCsv(text);
  if (!head) return { ok: false, refusal: { code: "CRM_IMPORT_EMPTY" } };

  if (body.length > IMPORT_ROW_LIMIT) {
    return {
      ok: false,
      refusal: { code: "CRM_IMPORT_TOO_MANY", found: body.length, limit: IMPORT_ROW_LIMIT },
    };
  }

  const headers = head.map((header, index) => header || `Column ${index + 1}`);
  return { ok: true, data: { headers, rows: body } };
}

export type ColumnMap = {
  name: number;
  phone: number;
  email: number;
  company: number;
  tags: number;
};

export type ImportRow = {
  line: number;
  name: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  tags: string[];
};

export type PlannedRow = ImportRow & {
  status: "new" | "duplicate" | "no_name";
  match: PersonMatch | null;
};

const cell = (values: string[], index: number) => (index >= 0 ? (values[index] ?? "").trim() : "");

export function rowFromLine(values: string[], map: ColumnMap, line: number): ImportRow {
  const tags = cell(values, map.tags)
    .split(/[;|]/)
    .map((tag) => tag.trim())
    .filter(Boolean);
  return {
    line,
    name: cell(values, map.name),
    phone: cell(values, map.phone) || null,
    email: cell(values, map.email) || null,
    company: cell(values, map.company) || null,
    tags,
  };
}

export function planRows(rows: string[][], map: ColumnMap, index: PeopleIndex): PlannedRow[] {
  const working: PeopleIndex = {
    byPhone: new Map(index.byPhone),
    byEmail: new Map(index.byEmail),
  };
  const planned: PlannedRow[] = [];

  rows.forEach((values, offset) => {
    const row = rowFromLine(values, map, offset + 2);
    if (row.phone || row.email) {
      // Two rows of the same file are checked against each other, so a file
      // never makes two people with one number.
      const found = lookupPersonIndex(working, { phone: row.phone, email: row.email });
      if (found) {
        planned.push({ ...row, status: "duplicate", match: found });
        return;
      }
    }
    if (!row.name) {
      planned.push({ ...row, status: "no_name", match: null });
      return;
    }
    planned.push({ ...row, status: "new", match: null });
    if (!row.phone && !row.email) return;
    const key = { id: `line-${row.line}`, name: row.name, lifecycle: "lead", source: "manual", matchedOn: "phone" as const };
    const phone = phoneKey(row.phone);
    const email = emailKey(row.email);
    if (phone) working.byPhone.set(phone, key);
    if (email) working.byEmail.set(email, key);
  });

  return planned;
}

export type ImportPlan = {
  headers: string[];
  map: ColumnMap;
  rows: PlannedRow[];
  newPeople: number;
  duplicates: number;
  missingNames: number;
};

export async function planImport(
  supabase: SupabaseClient,
  tenantId: string,
  file: ImportFile,
  map: ColumnMap,
): Promise<Result<ImportPlan>> {
  const index = await readPeopleIndex(supabase, tenantId);
  if (!index.ok) return index;
  const planned = planRows(file.rows, map, index.data);
  return {
    ok: true,
    data: {
      headers: file.headers,
      map,
      rows: planned,
      newPeople: planned.filter((row) => row.status === "new").length,
      duplicates: planned.filter((row) => row.status === "duplicate").length,
      missingNames: planned.filter((row) => row.status === "no_name").length,
    },
  };
}

export type ImportOutcome = {
  added: number;
  skipped: number;
  failed: Array<{ line: number; name: string; reason: string }>;
  skippedRows: Array<{ line: number; name: string; match: { id: string; name: string } | null }>;
};

/**
 * The plan is the promise: only rows marked new are written. A row that fails
 * its own insert is named and the rest still save, so one bad line cannot lose
 * a whole file.
 */
export async function runImport(
  supabase: SupabaseClient,
  tenantId: string,
  plan: ImportPlan,
): Promise<Result<ImportOutcome>> {
  const fresh = plan.rows.filter((row) => row.status === "new");
  const duplicateRows = plan.rows.filter((row) => row.status === "duplicate");
  const skippedRows = duplicateRows.map((row) => ({
    line: row.line,
    name: row.name,
    match: row.match ? { id: row.match.id, name: row.match.name } : null,
  }));

  const companyNames = [...new Set(fresh.map((row) => row.company).filter((name): name is string => Boolean(name)))];
  const companyIds = new Map<string, string>();
  for (const name of companyNames) {
    const created = await createCompany(supabase, tenantId, { name });
    if (!created.ok) continue;
    companyIds.set(name.toLowerCase(), created.data.company.id);
  }

  const now = new Date().toISOString();
  const payload = fresh.map((row) => ({
    tenant_id: tenantId,
    name: row.name,
    phone: row.phone,
    email: row.email ? row.email.toLowerCase() : null,
    source: "import",
    lifecycle: "won",
    won_at: now,
    last_activity_at: now,
    tags: row.tags,
    company_id: row.company ? (companyIds.get(row.company.toLowerCase()) ?? null) : null,
  }));

  const failed: ImportOutcome["failed"] = [];
  let added = 0;
  for (let start = 0; start < payload.length; start += 100) {
    const chunk = payload.slice(start, start + 100);
    const written = await query<Array<{ id: string }>>(() =>
      supabase.from("contacts").insert(chunk).select("id"),
    );
    if (written.ok) {
      added += written.data.length;
      continue;
    }
    // A chunk failed as a whole, so each row is tried alone and the bad one is named.
    for (const row of fresh.slice(start, start + 100)) {
      const one = await query<Array<{ id: string }>>(() =>
        supabase
          .from("contacts")
          .insert({
            tenant_id: tenantId,
            name: row.name,
            phone: row.phone,
            email: row.email ? row.email.toLowerCase() : null,
            source: "import",
            lifecycle: "won",
            won_at: now,
            last_activity_at: now,
            tags: row.tags,
            company_id: row.company ? (companyIds.get(row.company.toLowerCase()) ?? null) : null,
          })
          .select("id"),
      );
      if (one.ok) added += one.data.length;
      else failed.push({ line: row.line, name: row.name, reason: "This row was not saved." });
    }
  }

  return {
    ok: true,
    data: { added, skipped: skippedRows.length, failed, skippedRows },
  };
}
