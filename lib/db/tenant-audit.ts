import "server-only";

import { AppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { query, type Result } from "./result";
import type { AuditEntry } from "./types";

export const AUDIT_PAGE_SIZE = 20;

export type TenantAuditFilters = {
  action?: string;
  actorId?: string;
  from?: string;
  to?: string;
  page: number;
};

export type TenantAuditRow = AuditEntry & { actor: string | null };

export type TenantAuditPage = {
  rows: TenantAuditRow[];
  total: number;
  page: number;
  pages: number;
};

async function actorNames(ids: string[]): Promise<Map<string, string>> {
  const admin = getAdminSupabase();
  if (!admin || ids.length === 0) return new Map();
  const profiles = await query<Array<{ id: string; email: string; full_name: string | null }>>(
    () => admin.from("profiles").select("id, email, full_name").in("id", ids),
    "CRM_VALIDATION_FAILED",
  );
  return new Map((profiles.ok ? profiles.data : []).map((row) => [row.id, row.full_name ?? row.email]));
}

export async function listTenantAuditLog(
  tenantId: string,
  filters: TenantAuditFilters,
): Promise<Result<TenantAuditPage>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const page = Math.max(1, filters.page);
  const start = (page - 1) * AUDIT_PAGE_SIZE;

  let request = admin
    .from("audit_log")
    .select("*", { count: "exact" })
    .eq("tenant_id", tenantId);
  if (filters.action) request = request.ilike("action", `%${filters.action}%`);
  if (filters.actorId) request = request.eq("actor_id", filters.actorId);
  if (filters.from) request = request.gte("created_at", filters.from);
  if (filters.to) request = request.lte("created_at", filters.to);

  const { data, error, count } = await request
    .order("created_at", { ascending: false })
    .range(start, start + AUDIT_PAGE_SIZE - 1);

  if (error) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", {
        detail: { thrown: error.message, databaseCode: error.code },
      }),
    };
  }

  const rows = (data ?? []) as AuditEntry[];
  const names = await actorNames([...new Set(rows.map((row) => row.actor_id))]);
  const total = count ?? rows.length;

  return {
    ok: true,
    data: {
      rows: rows.map((row) => ({ ...row, actor: names.get(row.actor_id) ?? null })),
      total,
      page,
      pages: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)),
    },
  };
}

export async function listTenantAuditActors(
  tenantId: string,
): Promise<Result<Array<{ id: string; label: string }>>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const [tenantUsers, admins] = await Promise.all([
    query<Array<{ id: string; email: string; full_name: string | null }>>(
      () =>
        admin
          .from("profiles")
          .select("id, email, full_name")
          .eq("tenant_id", tenantId)
          .order("email", { ascending: true }),
      "CRM_VALIDATION_FAILED",
    ),
    query<Array<{ id: string; email: string; full_name: string | null }>>(
      () =>
        admin
          .from("profiles")
          .select("id, email, full_name")
          .eq("role", "praxis_admin")
          .order("email", { ascending: true }),
      "CRM_VALIDATION_FAILED",
    ),
  ]);
  if (!tenantUsers.ok) return tenantUsers;
  if (!admins.ok) return admins;

  return {
    ok: true,
    data: [...tenantUsers.data, ...admins.data].map((row) => ({
      id: row.id,
      label: row.full_name ?? row.email,
    })),
  };
}
