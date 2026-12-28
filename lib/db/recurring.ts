import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "./result";

export const RECURRING_ARCHIVE_LIMIT = 300;

/**
 * The ids among these clients that are archived. The repeat itself carries no
 * archive flag, and an archived client is not someone to bill again.
 */
export async function readArchivedClientIds(
  client: SupabaseClient,
  tenantId: string,
  ids: ReadonlyArray<string>,
): Promise<Result<Set<string>>> {
  const wanted = [...new Set(ids.filter(Boolean))];
  const archived = new Set<string>();
  if (wanted.length === 0) return { ok: true, data: archived };
  const slice = wanted.slice(0, RECURRING_ARCHIVE_LIMIT);

  const contacts = await query<Array<{ id: string; archived_at: string | null }>>(() =>
    client
      .from("contacts")
      .select("id, archived_at")
      .eq("tenant_id", tenantId)
      .in("id", slice)
      .returns<Array<{ id: string; archived_at: string | null }>>(),
  );
  if (!contacts.ok) return contacts;
  const companies = await query<Array<{ id: string; archived_at: string | null }>>(() =>
    client
      .from("companies")
      .select("id, archived_at")
      .eq("tenant_id", tenantId)
      .in("id", slice)
      .returns<Array<{ id: string; archived_at: string | null }>>(),
  );
  if (!companies.ok) return companies;

  for (const row of [...contacts.data, ...companies.data]) {
    if (row.archived_at) archived.add(row.id);
  }
  return { ok: true, data: archived };
}
