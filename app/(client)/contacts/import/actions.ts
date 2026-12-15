"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import {
  guessColumn,
  planImport,
  readImportFile,
  refusalSentence,
  runImport,
  type ColumnMap,
  type ImportFieldChoice,
  type ImportFieldRefusal,
} from "@/lib/db/contacts-import";
import { listFieldDefs } from "@/lib/db/custom-fields";
import { FIELD_LIMIT, type FieldType } from "@/lib/fields-words";
import { failAction } from "@/lib/errors/log";
import { guardAction } from "@/lib/http/action-guard";
import { getServerSupabase } from "@/lib/supabase/server";

const mapSchema = z.object({
  name: z.number().int().min(-1),
  phone: z.number().int().min(-1),
  email: z.number().int().min(-1),
  company: z.number().int().min(-1),
  tags: z.number().int().min(-1),
});

const fieldTypeSchema = z.enum(["text", "number", "money", "date", "yesno", "choice"]);

const fieldChoiceSchema = z.object({
  column: z.number().int().min(0),
  mode: z.enum(["new", "existing", "skip"]),
  label: z.string().max(200).optional(),
  type: fieldTypeSchema.optional(),
  choices: z.array(z.string().max(200)).max(60).optional(),
  fieldId: z.string().max(100).optional(),
});

const fieldChoicesSchema = z.array(fieldChoiceSchema).max(200);

const IMPORT_ACTION_LIMIT = {
  limit: 20,
  windowMs: 60_000,
  maxBytes: 2 * 1024 * 1024,
  timeoutMs: 30_000,
} as const;

const RATE_REFUSAL = "Too many requests. Try again in a minute.";

function guardImport<T>(userId: string, payload: unknown, run: () => Promise<T>) {
  return guardAction(
    {
      scope: "contacts-import",
      key: userId,
      ...IMPORT_ACTION_LIMIT,
      payload,
    },
    run,
  );
}

export type ColumnGuess = { type: FieldType; choices: string[] };

export type ImportExistingField = {
  id: string;
  label: string;
  type: FieldType;
  choices: string[];
};

export type ColumnsResult =
  | { error: string }
  | {
      error: null;
      headers: string[];
      found: number;
      guesses: ColumnGuess[];
      fields: ImportExistingField[];
      room: number;
    };

export type PreviewRow = {
  line: number;
  name: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  status: "new" | "duplicate" | "no_name";
  matchName: string | null;
};

export type PreviewResult =
  | { error: string }
  | {
      error: null;
      headers: string[];
      rows: PreviewRow[];
      newPeople: number;
      duplicates: number;
      missingNames: number;
      roomSentence: string | null;
      fieldRefused: string[];
    };

export type ImportResult =
  | { error: string }
  | {
      error: null;
      sentence: string;
      added: number;
      skipped: number;
      skippedRows: Array<{ line: number; name: string; id: string | null; matchName: string | null }>;
      failed: Array<{ line: number; name: string }>;
      fieldsAdded: Array<{ label: string; type: FieldType }>;
      fieldsRefused: Array<{ column: number; header: string; reason: string }>;
      keptExisting: number;
    };

async function context() {
  const session = await getClientSession();
  if (!session.ok) return { error: "Your session ended. Sign in and try again." as const };
  if (!can(session.data.role, "contacts.write")) {
    return { error: "Your role cannot add people. Ask the owner of this business." as const };
  }
  const supabase = await getServerSupabase();
  if (!supabase) return { error: "The app is not configured. Contact pr-axis." as const };
  return { session: session.data, supabase };
}

/** The headers of a pasted or chosen file, before any column is chosen. */
export async function readColumnsAction(text: string): Promise<ColumnsResult> {
  const ready = await context();
  if (ready.error) return { error: ready.error };

  const guarded = await guardImport(
    ready.session.userId,
    { text },
    async (): Promise<ColumnsResult> => {
      const file = readImportFile(text);
      if (!file.ok) return { error: refusalSentence(file.refusal) };

      const defs = await listFieldDefs(ready.supabase, ready.session.tenant.id, "person");
      if (!defs.ok) {
        await failAction(defs.error, { tenantId: ready.session.tenant.id, module: "contacts" });
        return { error: "The columns could not be read. Nothing was saved. Try again." };
      }

      return {
        error: null,
        headers: file.data.headers,
        found: file.data.rows.length,
        guesses: file.data.headers.map((_, index) => guessColumn(file.data, index)),
        fields: defs.data.active.map((field) => ({
          id: field.id,
          label: field.label,
          type: field.type,
          choices: field.choices,
        })),
        room: Math.max(0, FIELD_LIMIT - defs.data.active.length),
      };
    },
  );
  if (!guarded.ok) return { error: RATE_REFUSAL };
  return guarded.value;
}

function previewOf(plan: Awaited<ReturnType<typeof planImport>>): PreviewRow[] {
  if (!plan.ok) return [];
  return plan.data.rows.slice(0, 5).map((row) => ({
    line: row.line,
    name: row.name,
    phone: row.phone,
    email: row.email,
    company: row.company,
    status: row.status,
    matchName: row.match?.name ?? null,
  }));
}

/** The first five rows, marked with what a save would do. Nothing is written. */
export async function previewImportAction(
  text: string,
  map: ColumnMap,
  fields: ImportFieldChoice[] = [],
): Promise<PreviewResult> {
  const ready = await context();
  if (ready.error) return { error: ready.error };
  const parsedMap = mapSchema.safeParse(map);
  if (!parsedMap.success) return { error: "Choose a column for each field and try again." };
  const parsedFields = fieldChoicesSchema.safeParse(fields);
  if (!parsedFields.success) return { error: "Check the choice for each extra column and try again." };

  const guarded = await guardImport(
    ready.session.userId,
    { text, map: parsedMap.data, fields: parsedFields.data },
    async (): Promise<PreviewResult> => {
      const file = readImportFile(text);
      if (!file.ok) return { error: refusalSentence(file.refusal) };
      if (parsedMap.data.name < 0) {
        return { error: refusalSentence({ code: "CRM_IMPORT_NO_NAME", headers: file.data.headers }) };
      }

      const plan = await planImport(
        ready.supabase,
        ready.session.tenant.id,
        file.data,
        parsedMap.data,
        parsedFields.data,
      );
      if (!plan.ok) {
        await failAction(plan.error, { tenantId: ready.session.tenant.id, module: "contacts" });
        return { error: "The file could not be read. Nothing was saved. Try again." };
      }

      return {
        error: null,
        headers: plan.data.headers,
        rows: previewOf(plan),
        newPeople: plan.data.newPeople,
        duplicates: plan.data.duplicates,
        missingNames: plan.data.missingNames,
        roomSentence: plan.data.fields.roomSentence,
        fieldRefused: plan.data.fields.refused.map((field) => field.reason),
      };
    },
  );
  if (!guarded.ok) return { error: RATE_REFUSAL };
  return guarded.value;
}

/** The one write. The plan is made again, so the counts and the rows agree. */
export async function importPeopleAction(
  text: string,
  map: ColumnMap,
  fields: ImportFieldChoice[] = [],
): Promise<ImportResult> {
  const ready = await context();
  if (ready.error) return { error: ready.error };
  const parsedMap = mapSchema.safeParse(map);
  if (!parsedMap.success) return { error: "Choose a column for each field and try again." };
  const parsedFields = fieldChoicesSchema.safeParse(fields);
  if (!parsedFields.success) return { error: "Check the choice for each extra column and try again." };

  const tenantId = ready.session.tenant.id;
  const guarded = await guardImport(
    ready.session.userId,
    { text, map: parsedMap.data, fields: parsedFields.data },
    async (): Promise<ImportResult> => {
      const file = readImportFile(text);
      if (!file.ok) return { error: refusalSentence(file.refusal) };
      if (parsedMap.data.name < 0) {
        return { error: refusalSentence({ code: "CRM_IMPORT_NO_NAME", headers: file.data.headers }) };
      }

      const plan = await planImport(ready.supabase, tenantId, file.data, parsedMap.data, parsedFields.data);
      if (!plan.ok) {
        await failAction(plan.error, { tenantId, module: "contacts" });
        return { error: "The file could not be read. Nothing was saved. Try again." };
      }

      const outcome = await runImport(ready.supabase, tenantId, plan.data, {
        userId: ready.session.userId,
        role: ready.session.role,
      });
      if (!outcome.ok) {
        await failAction(outcome.error, { tenantId, module: "contacts" });
        return { error: "The file was not imported. Nothing was saved. Try again." };
      }

      revalidatePath("/contacts");
      revalidatePath("/contacts/import");
      if (outcome.data.fieldsAdded.length > 0) revalidatePath("/settings/fields");
      const { added, skipped, skippedRows, failed, sentence } = outcome.data;
      return {
        error: null,
        sentence,
        added,
        skipped,
        skippedRows: skippedRows.map((row) => ({
          line: row.line,
          name: row.name,
          id: row.match?.id ?? null,
          matchName: row.match?.name ?? null,
        })),
        failed: failed.map((row) => ({ line: row.line, name: row.name })),
        fieldsAdded: outcome.data.fieldsAdded.map((field) => ({ label: field.label, type: field.type })),
        fieldsRefused: outcome.data.fieldsRefused.map((field: ImportFieldRefusal) => ({
          column: field.column,
          header: field.header,
          reason: field.reason,
        })),
        keptExisting: outcome.data.keptExisting,
      };
    },
  );
  if (!guarded.ok) return { error: RATE_REFUSAL };
  return guarded.value;
}
