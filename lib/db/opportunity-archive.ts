import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "./result";
import { wonSummary, type WonSummary } from "./opportunities-board";

export type ArchivedDeal = {
  id: string;
  opportunity_id: string;
  contact_id: string;
  contact_name: string | null;
  contact_lifecycle: string | null;
  pipeline_id: string;
  stage_id: string;
  stage_name: string | null;
  title: string;
  value_amount: number | null;
  value_currency_code: string | null;
  expected_close_date: string | null;
  archived_at: string;
  archived_by: string | null;
  archived_by_role: string | null;
  row?: unknown;
};

/** The deals a tenant closed or deleted, newest first. Read only. */
export async function listArchivedDeals(
  supabase: SupabaseClient,
  tenantId: string,
  options: {
    limit: number;
    offset: number;
    search?: string;
    lifecycle?: "won" | "lost";
    archivedFrom?: string;
    archivedBefore?: string;
  },
): Promise<Result<{ rows: ArchivedDeal[]; total: number }>> {
  return query<{ rows: ArchivedDeal[]; total: number }>(async () => {
    let request = supabase
      .from("opportunity_archive")
      .select(
        "id, opportunity_id, contact_id, contact_name, contact_lifecycle, pipeline_id, stage_id, stage_name, title, value_amount, value_currency_code, expected_close_date, archived_at, archived_by, archived_by_role, row",
        { count: "exact" },
      )
      .eq("tenant_id", tenantId);
    if (options.lifecycle) request = request.eq("contact_lifecycle", options.lifecycle);
    if (options.archivedFrom) request = request.gte("archived_at", options.archivedFrom);
    if (options.archivedBefore) request = request.lt("archived_at", options.archivedBefore);
    request = request
      .order("archived_at", { ascending: false })
      .range(options.offset, options.offset + options.limit - 1);

    const search = options.search?.trim();
    if (search) {
      request = request.or(
        `title.ilike.%${search.replace(/[%_,]/g, (m) => `\\${m}`)}%,contact_name.ilike.%${search.replace(/[%_,]/g, (m) => `\\${m}`)}%`,
      );
    }

    const { data, error, count } = await request;
    if (error) return { data: null, error };
    return { data: { rows: (data ?? []) as ArchivedDeal[], total: count ?? 0 }, error: null };
  });
}

/** Won deals in one pipeline for a date range, counted with the board money rule. */
export async function getPipelineWonSummary(
  supabase: SupabaseClient,
  tenantId: string,
  pipelineId: string,
  range: { startIso: string; endIso: string },
  currency: string | null,
): Promise<Result<WonSummary>> {
  const rows = await query<Array<{ value_amount: number | string | null; value_currency_code: string | null }>>(
    () =>
      supabase
        .from("opportunity_archive")
        .select("value_amount, value_currency_code")
        .eq("tenant_id", tenantId)
        .eq("pipeline_id", pipelineId)
        .eq("contact_lifecycle", "won")
        .gte("archived_at", range.startIso)
        .lt("archived_at", range.endIso),
  );
  if (!rows.ok) return rows;
  return { ok: true, data: wonSummary(rows.data, currency) };
}

export type ArchivePerson = {
  name: string;
  href: string | null;
  note: string | null;
};

/**
 * A name links only while the person still exists for this business. The purge
 * can remove a person after their deal is archived, and that deal keeps its
 * name; a link there would open a page that is gone.
 */
export function archivePerson(
  row: Pick<ArchivedDeal, "contact_id" | "contact_name">,
  liveContactIds: ReadonlySet<string> | null,
): ArchivePerson {
  if (!row.contact_name) return { name: "Not recorded", href: null, note: null };
  // A failed read of the people says nothing about who is gone, so it claims nothing.
  if (liveContactIds === null) return { name: row.contact_name, href: null, note: null };
  if (!liveContactIds.has(row.contact_id)) {
    return { name: row.contact_name, href: null, note: "Removed from your contacts." };
  }
  return { name: row.contact_name, href: `/contacts/${row.contact_id}`, note: null };
}

/** One line for a row: why the deal left, in plain words. */
export function archiveReasonLine(lifecycle: string | null): string {
  if (lifecycle === "won") return "Won";
  if (lifecycle === "lost") return "Lost";
  if (lifecycle === "later") return "Set for later";
  return "Removed";
}
