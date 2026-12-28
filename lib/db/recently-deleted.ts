import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  RECENTLY_DELETED_ROWS,
  recentlyDeletedList,
  sinceDeleted,
  type RecentlyDeletedRow,
  type RecentlyDeletedType,
} from "@/lib/recently-deleted";
import { AppError } from "@/lib/errors";
import { query, type Result } from "./result";

type RawRow = {
  id: string;
  name?: string | null;
  number?: string | null;
  title?: string | null;
  deleted_at: string | null;
  deleted_by: string | null;
};

const TABLE: Record<RecentlyDeletedType, string> = {
  contact: "contacts",
  project: "projects",
  invoice: "customer_invoices",
  quote: "quotes",
};

function label(type: RecentlyDeletedType, row: RawRow): string {
  if (type === "invoice") return row.number?.trim() || "Invoice";
  if (type === "quote") {
    const title = row.title?.trim();
    const number = row.number?.trim();
    if (title && number) return `${number} · ${title}`;
    return title || number || "Quote";
  }
  return row.name?.trim() || "Untitled";
}

/**
 * What the business deleted in the last 30 days: one bounded read per kind,
 * newest first, and one read for the names of the people who deleted them.
 */
export async function listRecentlyDeleted(
  supabase: SupabaseClient,
  tenantId: string,
  now: Date = new Date(),
): Promise<Result<RecentlyDeletedRow[]>> {
  const since = sinceDeleted(now);
  // Each kind needs its own literal select, because a table name built at run
  // time loses the row type. All four reads run together and are capped.
  const [contacts, projects, invoices, quotes] = await Promise.all([
    query<RawRow[]>(() =>
      supabase
        .from("contacts")
        .select("id, name, deleted_at, deleted_by")
        .eq("tenant_id", tenantId)
        .not("deleted_at", "is", null)
        .gte("deleted_at", since)
        .order("deleted_at", { ascending: false })
        .limit(RECENTLY_DELETED_ROWS),
    ),
    query<RawRow[]>(() =>
      supabase
        .from("projects")
        .select("id, name, deleted_at, deleted_by")
        .eq("tenant_id", tenantId)
        .not("deleted_at", "is", null)
        .gte("deleted_at", since)
        .order("deleted_at", { ascending: false })
        .limit(RECENTLY_DELETED_ROWS),
    ),
    query<RawRow[]>(() =>
      supabase
        .from("customer_invoices")
        .select("id, number, deleted_at, deleted_by")
        .eq("tenant_id", tenantId)
        .not("deleted_at", "is", null)
        .gte("deleted_at", since)
        .order("deleted_at", { ascending: false })
        .limit(RECENTLY_DELETED_ROWS),
    ),
    query<RawRow[]>(() =>
      supabase
        .from("quotes")
        .select("id, number, title, deleted_at, deleted_by")
        .eq("tenant_id", tenantId)
        .not("deleted_at", "is", null)
        .gte("deleted_at", since)
        .order("deleted_at", { ascending: false })
        .limit(RECENTLY_DELETED_ROWS),
    ),
  ]);

  const failed = [contacts, projects, invoices, quotes].find((result) => !result.ok);
  if (failed && !failed.ok) return failed;

  const rows: RecentlyDeletedRow[] = [];
  const byType: Array<[RecentlyDeletedType, RawRow[]]> = [
    ["contact", contacts.ok ? contacts.data : []],
    ["project", projects.ok ? projects.data : []],
    ["invoice", invoices.ok ? invoices.data : []],
    ["quote", quotes.ok ? quotes.data : []],
  ];
  for (const [type, entries] of byType) {
    for (const row of entries) {
      if (!row.deleted_at) continue;
      rows.push({
        type,
        id: row.id,
        name: label(type, row),
        deletedAt: row.deleted_at,
        deletedBy: row.deleted_by,
        deletedByName: null,
      });
    }
  }

  const actorIds = [...new Set(rows.map((row) => row.deletedBy).filter((id): id is string => !!id))];
  if (actorIds.length > 0) {
    const people = await query<Array<{ id: string; full_name: string | null; email: string | null }>>(
      () => supabase.from("profiles").select("id, full_name, email").in("id", actorIds),
    );
    if (!people.ok) return people;
    const names = new Map(
      people.data.map((person) => [person.id, person.full_name?.trim() || person.email || null]),
    );
    for (const row of rows) {
      row.deletedByName = row.deletedBy ? (names.get(row.deletedBy) ?? null) : null;
    }
  }

  return {
    ok: true,
    data: recentlyDeletedList(rows, { from: since, to: now.toISOString() }),
  };
}

/**
 * Put one record back. A deleted client also brings back the projects, invoices
 * and quotes that went with it in the same delete, and nothing else is touched.
 */
export async function restoreDeletedRecord(
  supabase: SupabaseClient,
  tenantId: string,
  type: RecentlyDeletedType,
  id: string,
): Promise<Result<{ linked: Partial<Record<RecentlyDeletedType, number>> }>> {
  const read = await query<{ deleted_at: string | null } | null>(() =>
    supabase
      .from(TABLE[type])
      .select("deleted_at")
      .eq("tenant_id", tenantId)
      .eq("id", id)
      .maybeSingle<{ deleted_at: string | null }>(),
  );
  if (!read.ok) return read;
  if (!read.data?.deleted_at) {
    return { ok: false, error: new AppError("CRM_DELETED_RECORD_NOT_FOUND") };
  }

  const cleared = await query<Array<{ id: string }>>(() =>
    supabase
      .from(TABLE[type])
      .update({ deleted_at: null, deleted_by: null })
      .eq("tenant_id", tenantId)
      .eq("id", id)
      .not("deleted_at", "is", null)
      .select("id"),
  );
  if (!cleared.ok) return cleared;
  if (cleared.data.length === 0) {
    return { ok: false, error: new AppError("CRM_DELETED_RECORD_NOT_FOUND") };
  }

  const linked: Partial<Record<RecentlyDeletedType, number>> = {};
  if (type !== "contact") return { ok: true, data: { linked } };

  for (const kind of ["project", "invoice", "quote"] as const) {
    const restored = await query<Array<{ id: string }>>(() =>
      supabase
        .from(TABLE[kind])
        .update({ deleted_at: null, deleted_by: null })
        .eq("tenant_id", tenantId)
        .eq("contact_id", id)
        .eq("deleted_at", read.data!.deleted_at)
        .select("id"),
    );
    if (!restored.ok) return restored;
    if (restored.data.length > 0) linked[kind] = restored.data.length;
  }

  return { ok: true, data: { linked } };
}

type LiveRow = {
  name?: string | null;
  number?: string | null;
  title?: string | null;
  deleted_at: string | null;
  sent_at?: string | null;
};

/**
 * Soft delete one record through the D-625 path: the row keeps its data, and
 * only the deleted date and who did it change. A sent invoice or quote is
 * flagged, because the client already has it.
 */
export async function deleteRecord(
  supabase: SupabaseClient,
  tenantId: string,
  type: RecentlyDeletedType,
  id: string,
  deletedBy: string | null,
): Promise<Result<{ name: string; sent: boolean }>> {
  if (type === "contact") {
    return { ok: false, error: new AppError("CRM_VALIDATION_FAILED", { detail: { reason: "Kind not deletable here" } }) };
  }

  if (type === "project") {
    const live = await query<LiveRow | null>(() =>
      supabase
        .from("projects")
        .select("name, deleted_at")
        .eq("tenant_id", tenantId)
        .eq("id", id)
        .maybeSingle<LiveRow>(),
    );
    return finishDelete(supabase, tenantId, type, id, deletedBy, live, null);
  }

  if (type === "invoice") {
    const live = await query<LiveRow | null>(() =>
      supabase
        .from("customer_invoices")
        .select("number, deleted_at, sent_at")
        .eq("tenant_id", tenantId)
        .eq("id", id)
        .maybeSingle<LiveRow>(),
    );
    return finishDelete(supabase, tenantId, type, id, deletedBy, live, "customer_invoices");
  }

  const live = await query<LiveRow | null>(() =>
    supabase
      .from("quotes")
      .select("number, title, deleted_at, sent_at")
      .eq("tenant_id", tenantId)
      .eq("id", id)
      .maybeSingle<LiveRow>(),
  );
  return finishDelete(supabase, tenantId, type, id, deletedBy, live, "quotes");
}

async function finishDelete(
  supabase: SupabaseClient,
  tenantId: string,
  type: RecentlyDeletedType,
  id: string,
  deletedBy: string | null,
  live: Result<LiveRow | null>,
  table: "customer_invoices" | "quotes" | null,
): Promise<Result<{ name: string; sent: boolean }>> {
  if (!live.ok) return live;
  if (!live.data) return { ok: false, error: new AppError("CRM_DELETED_RECORD_NOT_FOUND") };
  if (live.data.deleted_at) return { ok: false, error: new AppError("CRM_VALIDATION_FAILED", { detail: { reason: "Already deleted" } }) };

  const name = label(type, { id, ...live.data, deleted_by: null });
  const cleared = await query<Array<{ id: string }>>(() =>
    (table
      ? supabase.from(table)
      : supabase.from("projects")
    )
      .update({ deleted_at: new Date().toISOString(), deleted_by: deletedBy })
      .eq("tenant_id", tenantId)
      .eq("id", id)
      .is("deleted_at", null)
      .select("id"),
  );
  if (!cleared.ok) return cleared;
  if (cleared.data.length === 0) {
    return { ok: false, error: new AppError("CRM_DELETED_RECORD_NOT_FOUND") };
  }

  return { ok: true, data: { name, sent: Boolean(live.data.sent_at) } };
}

/** The name of a record that no longer opens because it was deleted, else null. */
export async function readDeletedRecord(
  supabase: SupabaseClient,
  tenantId: string,
  type: RecentlyDeletedType,
  id: string,
): Promise<Result<string | null>> {
  const deleted = await query<RawRow | null>(() => {
    if (type === "contact") {
      return supabase.from("contacts").select("id, name, deleted_at, deleted_by")
        .eq("tenant_id", tenantId).eq("id", id).not("deleted_at", "is", null)
        .maybeSingle<RawRow>();
    }
    if (type === "project") {
      return supabase.from("projects").select("id, name, deleted_at, deleted_by")
        .eq("tenant_id", tenantId).eq("id", id).not("deleted_at", "is", null)
        .maybeSingle<RawRow>();
    }
    if (type === "invoice") {
      return supabase.from("customer_invoices").select("id, number, deleted_at, deleted_by")
        .eq("tenant_id", tenantId).eq("id", id).not("deleted_at", "is", null)
        .maybeSingle<RawRow>();
    }
    return supabase.from("quotes").select("id, number, title, deleted_at, deleted_by")
      .eq("tenant_id", tenantId).eq("id", id).not("deleted_at", "is", null)
      .maybeSingle<RawRow>();
  });
  if (!deleted.ok) return deleted;
  if (!deleted.data) return { ok: true, data: null };
  return { ok: true, data: label(type, deleted.data) };
}
