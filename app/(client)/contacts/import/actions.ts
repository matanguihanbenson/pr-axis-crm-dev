"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import {
  planImport,
  readImportFile,
  refusalSentence,
  runImport,
  type ColumnMap,
} from "@/lib/db/contacts-import";
import { failAction } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";

const mapSchema = z.object({
  name: z.number().int().min(-1),
  phone: z.number().int().min(-1),
  email: z.number().int().min(-1),
  company: z.number().int().min(-1),
  tags: z.number().int().min(-1),
});

export type ColumnsResult =
  | { error: string }
  | { error: null; headers: string[]; found: number };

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

  const file = readImportFile(text);
  if (!file.ok) return { error: refusalSentence(file.refusal) };
  return { error: null, headers: file.data.headers, found: file.data.rows.length };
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
export async function previewImportAction(text: string, map: ColumnMap): Promise<PreviewResult> {
  const ready = await context();
  if (ready.error) return { error: ready.error };
  const parsedMap = mapSchema.safeParse(map);
  if (!parsedMap.success) return { error: "Choose a column for each field and try again." };

  const file = readImportFile(text);
  if (!file.ok) return { error: refusalSentence(file.refusal) };
  if (parsedMap.data.name < 0) {
    return { error: refusalSentence({ code: "CRM_IMPORT_NO_NAME", headers: file.data.headers }) };
  }

  const plan = await planImport(ready.supabase, ready.session.tenant.id, file.data, parsedMap.data);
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
  };
}

/** The one write. The plan is made again, so the counts and the rows agree. */
export async function importPeopleAction(text: string, map: ColumnMap): Promise<ImportResult> {
  const ready = await context();
  if (ready.error) return { error: ready.error };
  const parsedMap = mapSchema.safeParse(map);
  if (!parsedMap.success) return { error: "Choose a column for each field and try again." };

  const file = readImportFile(text);
  if (!file.ok) return { error: refusalSentence(file.refusal) };
  if (parsedMap.data.name < 0) {
    return { error: refusalSentence({ code: "CRM_IMPORT_NO_NAME", headers: file.data.headers }) };
  }

  const tenantId = ready.session.tenant.id;
  const plan = await planImport(ready.supabase, tenantId, file.data, parsedMap.data);
  if (!plan.ok) {
    await failAction(plan.error, { tenantId, module: "contacts" });
    return { error: "The file could not be read. Nothing was saved. Try again." };
  }

  const outcome = await runImport(ready.supabase, tenantId, plan.data);
  if (!outcome.ok) {
    await failAction(outcome.error, { tenantId, module: "contacts" });
    return { error: "The file was not imported. Nothing was saved. Try again." };
  }

  revalidatePath("/contacts");
  revalidatePath("/contacts/import");
  const { added, skipped, skippedRows, failed } = outcome.data;
  return {
    error: null,
    sentence: `Added ${added} ${added === 1 ? "person" : "people"}. Skipped ${skipped} that ${skipped === 1 ? "was" : "were"} already on your list.`,
    added,
    skipped,
    skippedRows: skippedRows.map((row) => ({
      line: row.line,
      name: row.name,
      id: row.match?.id ?? null,
      matchName: row.match?.name ?? null,
    })),
    failed: failed.map((row) => ({ line: row.line, name: row.name })),
  };
}

