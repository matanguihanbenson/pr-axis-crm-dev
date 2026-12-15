import type { SupabaseClient } from "@supabase/supabase-js";
import {
  FIELD_LIMIT,
  FIELD_TYPES,
  checkValue,
  cleanChoices,
  cleanLabel,
  fieldRoomSentence,
  guessFieldType,
  refusedFieldKind,
  refusedFieldSentence,
  typeLabel,
  type FieldDef,
  type FieldType,
} from "@/lib/fields-words";
import { createCompany } from "./companies";
import {
  emailKey,
  lookupPersonIndex,
  phoneKey,
  readPeopleIndex,
  type PeopleIndex,
  type PersonMatch,
} from "./contacts";
import { addField, listFieldDefs, type FieldActor } from "./custom-fields";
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

export function guessColumn(file: ImportFile, column: number): { type: FieldType; choices: string[] } {
  return guessFieldType(file.rows.slice(0, 20).map((row) => row[column] ?? ""));
}

export type ColumnMap = {
  name: number;
  phone: number;
  email: number;
  company: number;
  tags: number;
};

export type ImportFieldChoice = {
  column: number;
  mode: "new" | "existing" | "skip";
  label?: string;
  type?: FieldType;
  choices?: string[];
  fieldId?: string;
};

export type ImportFieldRefusal = {
  column: number;
  header: string;
  label: string;
  reason: string;
};

export type ImportFieldColumn =
  | { column: number; header: string; kind: "existing"; def: FieldDef }
  | { column: number; header: string; kind: "new"; label: string; type: FieldType; choices: string[] };

export type ImportFieldPlan = {
  columns: ImportFieldColumn[];
  refused: ImportFieldRefusal[];
  needed: number;
  room: number;
  roomSentence: string | null;
};

const BUILT_IN_KEYS: Array<keyof ColumnMap> = ["name", "phone", "email", "company", "tags"];

const cell = (values: string[], index: number) => (index >= 0 ? (values[index] ?? "").trim() : "");

function valueSentence(header: string, value: string, label: string, type: FieldType): string {
  return `Column "${header}" has the value "${value}", which the ${typeLabel(type)} field "${label}" cannot hold.`;
}

function firstBadValue(
  field: { type: FieldType; label: string; choices: string[] },
  values: string[],
): string | null {
  for (const value of values) {
    const checked = checkValue({ ...field, is_required: false }, value);
    if (!checked.ok) return value;
  }
  return null;
}

/**
 * Every column that is not a built-in fact gets one plan: a new field, an
 * existing active field, or nothing. The room and the types are checked here so
 * the screen and the save say the same thing.
 */
export function resolveImportFields(
  headers: string[],
  rows: string[][],
  map: ColumnMap,
  choices: ImportFieldChoice[],
  defs: { active: FieldDef[]; retired: FieldDef[] },
): ImportFieldPlan {
  const builtInColumns = new Set(BUILT_IN_KEYS.map((key) => map[key]).filter((index) => index >= 0));
  const activeById = new Map(defs.active.map((def) => [def.id, def]));
  const activeByLabel = new Map(defs.active.map((def) => [def.label.trim().toLowerCase(), def]));
  const retiredLabels = new Set(defs.retired.map((def) => def.label.trim().toLowerCase()));
  const room = Math.max(0, FIELD_LIMIT - defs.active.length);

  const columns: ImportFieldColumn[] = [];
  const refused: ImportFieldRefusal[] = [];
  const usedColumns = new Set<number>();
  const newLabels = new Set<string>();
  let acceptedNew = 0;
  let needed = 0;

  for (const choice of choices) {
    if (!Number.isInteger(choice.column) || choice.column < 0 || choice.column >= headers.length) continue;
    if (builtInColumns.has(choice.column) || usedColumns.has(choice.column)) continue;
    usedColumns.add(choice.column);

    const header = headers[choice.column] ?? `Column ${choice.column + 1}`;
    if (refusedFieldKind(header)) {
      refused.push({
        column: choice.column,
        header,
        label: cleanLabel(choice.label ?? header),
        reason: refusedFieldSentence(header, "column"),
      });
      continue;
    }
    if (choice.mode === "skip") continue;
    const values = rows.map((row) => cell(row, choice.column)).filter(Boolean);

    if (choice.mode === "existing") {
      const def = choice.fieldId ? activeById.get(choice.fieldId) : undefined;
      if (!def) {
        refused.push({
          column: choice.column,
          header,
          label: header,
          reason: `Column "${header}" was not imported because its field is set aside or gone.`,
        });
        continue;
      }
      if (refusedFieldKind(def.label)) {
        refused.push({
          column: choice.column,
          header,
          label: def.label,
          reason: refusedFieldSentence(header, "column"),
        });
        continue;
      }
      const bad = firstBadValue(def, values);
      if (bad !== null) {
        refused.push({ column: choice.column, header, label: def.label, reason: valueSentence(header, bad, def.label, def.type) });
        continue;
      }
      columns.push({ column: choice.column, header, kind: "existing", def });
      continue;
    }

    const label = cleanLabel(choice.label ?? header);
    if (!label) {
      refused.push({ column: choice.column, header, label: header, reason: `Column "${header}" needs a field name.` });
      continue;
    }
    if (refusedFieldKind(label)) {
      refused.push({
        column: choice.column,
        header,
        label,
        reason: refusedFieldSentence(header, "column"),
      });
      continue;
    }
    const type = choice.type;
    if (!type || !FIELD_TYPES.some((entry) => entry.value === type)) {
      refused.push({ column: choice.column, header, label, reason: `Column "${header}" has a field type the app does not know.` });
      continue;
    }

    const sameLabel = activeByLabel.get(label.toLowerCase());
    if (sameLabel) {
      if (refusedFieldKind(sameLabel.label)) {
        refused.push({
          column: choice.column,
          header,
          label: sameLabel.label,
          reason: refusedFieldSentence(header, "column"),
        });
        continue;
      }
      const bad = firstBadValue(sameLabel, values);
      if (bad !== null) {
        refused.push({
          column: choice.column,
          header,
          label: sameLabel.label,
          reason: valueSentence(header, bad, sameLabel.label, sameLabel.type),
        });
        continue;
      }
      columns.push({ column: choice.column, header, kind: "existing", def: sameLabel });
      continue;
    }
    if (retiredLabels.has(label.toLowerCase())) {
      refused.push({
        column: choice.column,
        header,
        label,
        reason: `Column "${header}" cannot use the name "${label}" because a field with that name is set aside.`,
      });
      continue;
    }
    if (newLabels.has(label.toLowerCase())) {
      refused.push({
        column: choice.column,
        header,
        label,
        reason: `Column "${header}" cannot use the name "${label}" because another column in this file uses it.`,
      });
      continue;
    }

    let fieldChoices: string[] = [];
    if (type === "choice") {
      const fromFile = choice.choices?.length ? choice.choices : values;
      fieldChoices = cleanChoices(fromFile);
      if (fieldChoices.length === 0) {
        refused.push({
          column: choice.column,
          header,
          label,
          reason: `Column "${header}" needs at least one choice to become a Pick one field.`,
        });
        continue;
      }
    }

    needed += 1;
    if (defs.active.length + acceptedNew >= FIELD_LIMIT) {
      refused.push({
        column: choice.column,
        header,
        label,
        reason: `Column "${header}" was not added because this business has ${FIELD_LIMIT} fields for a person.`,
      });
      continue;
    }

    const bad = firstBadValue({ type, label, choices: fieldChoices }, values);
    if (bad !== null) {
      refused.push({ column: choice.column, header, label, reason: valueSentence(header, bad, label, type) });
      continue;
    }

    newLabels.add(label.toLowerCase());
    acceptedNew += 1;
    columns.push({ column: choice.column, header, kind: "new", label, type, choices: fieldChoices });
  }

  return {
    columns,
    refused,
    needed,
    room,
    roomSentence: needed > room ? fieldRoomSentence(needed, room) : null,
  };
}

export type ImportRow = {
  line: number;
  name: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  tags: string[];
  cells: string[];
};

export type PlannedRow = ImportRow & {
  status: "new" | "duplicate" | "no_name";
  match: PersonMatch | null;
};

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
    cells: values.map((value) => value.trim()),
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
  fields: ImportFieldPlan;
};

export async function planImport(
  supabase: SupabaseClient,
  tenantId: string,
  file: ImportFile,
  map: ColumnMap,
  fieldChoices: ImportFieldChoice[] = [],
): Promise<Result<ImportPlan>> {
  const index = await readPeopleIndex(supabase, tenantId);
  if (!index.ok) return index;
  const defs = await listFieldDefs(supabase, tenantId, "person");
  if (!defs.ok) return defs;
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
      fields: resolveImportFields(file.headers, file.rows, map, fieldChoices, defs.data),
    },
  };
}

export type ImportOutcome = {
  added: number;
  skipped: number;
  failed: Array<{ line: number; name: string; reason: string }>;
  skippedRows: Array<{ line: number; name: string; match: { id: string; name: string } | null }>;
  fieldsAdded: Array<{ id: string; label: string; type: FieldType }>;
  fieldsRefused: ImportFieldRefusal[];
  keptExisting: number;
  sentence: string;
};

export function importSentence(
  outcome: Pick<ImportOutcome, "added" | "skipped" | "fieldsAdded" | "fieldsRefused" | "keptExisting">,
): string {
  const parts = [
    `Added ${outcome.added} ${outcome.added === 1 ? "person" : "people"}. Skipped ${outcome.skipped} that ${outcome.skipped === 1 ? "was" : "were"} already on your list.`,
  ];
  if (outcome.fieldsAdded.length) {
    parts.push(
      `Added ${outcome.fieldsAdded.length} new ${outcome.fieldsAdded.length === 1 ? "field" : "fields"}: ${outcome.fieldsAdded.map((field) => field.label).join(", ")}.`,
    );
  }
  if (outcome.keptExisting > 0) {
    parts.push(
      `${outcome.keptExisting} ${outcome.keptExisting === 1 ? "person" : "people"} already had a value and kept it.`,
    );
  }
  if (outcome.fieldsRefused.length) {
    parts.push(
      `Refused ${outcome.fieldsRefused.length} ${outcome.fieldsRefused.length === 1 ? "column" : "columns"}: ${outcome.fieldsRefused.map((field) => field.reason).join(" ")}`,
    );
  }
  return parts.join(" ");
}

function isRealPersonId(id: string): boolean {
  return !id.startsWith("line-");
}

/**
 * The plan is the promise: only rows marked new are written. A row that fails
 * its own insert is named and the rest still save, so one bad line cannot lose
 * a whole file. Own fields are created and filled in the same press; a field
 * that cannot be added or held is named and never stops the people.
 */
export async function runImport(
  supabase: SupabaseClient,
  tenantId: string,
  plan: ImportPlan,
  actor: FieldActor,
): Promise<Result<ImportOutcome>> {
  const fresh = plan.rows.filter((row) => row.status === "new");
  const duplicateRows = plan.rows.filter((row) => row.status === "duplicate");
  const skippedRows = duplicateRows.map((row) => ({
    line: row.line,
    name: row.name,
    match: row.match ? { id: row.match.id, name: row.match.name } : null,
  }));

  const fieldsAdded: Array<{ id: string; label: string; type: FieldType }> = [];
  const fieldsRefused: ImportFieldRefusal[] = [...plan.fields.refused];
  type Target = { column: number; header: string; def: FieldDef };
  const targets: Target[] = [];

  for (const column of plan.fields.columns) {
    if (column.kind === "existing") {
      targets.push({ column: column.column, header: column.header, def: column.def });
      continue;
    }
    const added = await addField(supabase, tenantId, actor, {
      label: column.label,
      type: column.type,
      choices: column.choices,
      isRequired: false,
    });
    if (!added.ok) {
      fieldsRefused.push({
        column: column.column,
        header: column.header,
        label: column.label,
        reason: `Column "${column.header}" was not added: ${added.error.message}`,
      });
      continue;
    }
    fieldsAdded.push({ id: added.data.id, label: column.label, type: column.type });
    targets.push({
      column: column.column,
      header: column.header,
      def: {
        id: added.data.id,
        record_type: "person",
        label: column.label,
        type: column.type,
        choices: column.choices,
        is_required: false,
        position: added.data.position,
        retired_at: null,
      },
    });
  }

  const duplicateTargets = duplicateRows.filter((row) => row.match && isRealPersonId(row.match.id));
  const duplicateIds = [...new Set(duplicateTargets.map((row) => row.match!.id))];
  const existingValues = new Map<string, string>();
  if (duplicateIds.length > 0 && targets.length > 0) {
    for (let start = 0; start < duplicateIds.length; start += 100) {
      const chunk = duplicateIds.slice(start, start + 100);
      const rows = await query<Array<{ record_id: string; field_id: string; value_text: string }>>(() =>
        supabase
          .from("custom_field_values")
          .select("record_id, field_id, value_text")
          .eq("tenant_id", tenantId)
          .in("record_id", chunk)
          .in("field_id", targets.map((target) => target.def.id)),
      );
      if (!rows.ok) return rows;
      for (const row of rows.data) {
        existingValues.set(`${row.record_id}:${row.field_id}`, row.value_text);
      }
    }
  }

  const companyNames = [...new Set(fresh.map((row) => row.company).filter((name): name is string => Boolean(name)))];
  const companyIds = new Map<string, string>();
  for (const name of companyNames) {
    const created = await createCompany(supabase, tenantId, { name });
    if (!created.ok) continue;
    companyIds.set(name.toLowerCase(), created.data.company.id);
  }

  const now = new Date().toISOString();
  const pending = fresh.map((row) => ({ row, id: crypto.randomUUID() }));
  const payloadOf = (entry: { row: PlannedRow; id: string }) => ({
    id: entry.id,
    tenant_id: tenantId,
    name: entry.row.name,
    phone: entry.row.phone,
    email: entry.row.email ? entry.row.email.toLowerCase() : null,
    source: "import",
    lifecycle: "won",
    won_at: now,
    last_activity_at: now,
    tags: entry.row.tags,
    company_id: entry.row.company ? (companyIds.get(entry.row.company.toLowerCase()) ?? null) : null,
  });

  const failed: ImportOutcome["failed"] = [];
  const savedNew: Array<{ row: PlannedRow; id: string }> = [];
  let added = 0;
  for (let start = 0; start < pending.length; start += 100) {
    const chunk = pending.slice(start, start + 100);
    const written = await query<Array<{ id: string }>>(() =>
      supabase.from("contacts").insert(chunk.map(payloadOf)).select("id"),
    );
    if (written.ok) {
      added += written.data.length;
      const saved = new Set(written.data.map((row) => row.id));
      for (const entry of chunk) if (saved.has(entry.id)) savedNew.push(entry);
      continue;
    }
    // A chunk failed as a whole, so each row is tried alone and the bad one is named.
    for (const entry of chunk) {
      const one = await query<Array<{ id: string }>>(() =>
        supabase.from("contacts").insert(payloadOf(entry)).select("id"),
      );
      if (one.ok && one.data.length > 0) {
        added += one.data.length;
        savedNew.push(entry);
      } else {
        failed.push({ line: entry.row.line, name: entry.row.name, reason: "This row was not saved." });
      }
    }
  }

  const keptIds = new Set<string>();
  for (const target of targets) {
    const records: Array<{ tenant_id: string; field_id: string; record_id: string; value_text: string }> = [];
    const seen = new Set<string>();
    const check = (raw: string) =>
      checkValue(
        { type: target.def.type, label: target.def.label, choices: target.def.choices, is_required: false },
        raw,
      );

    for (const entry of savedNew) {
      const raw = cell(entry.row.cells, target.column);
      if (!raw) continue;
      const checked = check(raw);
      if (!checked.ok || checked.data === null) continue;
      const key = `${entry.id}:${target.def.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      records.push({ tenant_id: tenantId, field_id: target.def.id, record_id: entry.id, value_text: checked.data });
    }

    for (const row of duplicateTargets) {
      const raw = cell(row.cells, target.column);
      if (!raw) continue;
      const checked = check(raw);
      if (!checked.ok || checked.data === null) continue;
      const recordId = row.match!.id;
      const key = `${recordId}:${target.def.id}`;
      const existing = existingValues.get(key);
      if (existing !== undefined && existing.trim() !== "") {
        keptIds.add(recordId);
        continue;
      }
      if (seen.has(key)) continue;
      seen.add(key);
      records.push({ tenant_id: tenantId, field_id: target.def.id, record_id: recordId, value_text: checked.data });
    }

    for (let start = 0; start < records.length; start += 200) {
      const chunk = records.slice(start, start + 200);
      const saved = await query<null>(async () => {
        const { error } = await supabase
          .from("custom_field_values")
          .upsert(chunk, { onConflict: "field_id,record_id" });
        return { data: null, error };
      });
      if (!saved.ok) {
        fieldsRefused.push({
          column: target.column,
          header: target.header,
          label: target.def.label,
          reason: `Column "${target.header}" had values that could not be saved.`,
        });
        break;
      }
    }
  }

  const keptExisting = keptIds.size;
  const outcome: Omit<ImportOutcome, "sentence"> = {
    added,
    skipped: skippedRows.length,
    failed,
    skippedRows,
    fieldsAdded,
    fieldsRefused,
    keptExisting,
  };
  return { ok: true, data: { ...outcome, sentence: importSentence(outcome) } };
}
