import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { logAuditFailure } from "@/lib/errors/log";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { AuditEntry } from "./types";
import { query, type Result } from "./result";

export type AuditInput = {
  tenantId?: string | null;
  actorId: string;
  actorRole: string;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  detail?: Record<string, unknown>;
  module?: string | null;
};

/**
 * Append-only. The one app-level writer logs its own failure, so neither the
 * result nor the throw helper can skip the health event. The row is written by
 * the service-role function, because no client may choose its own actor or
 * tenant. SQL functions write their own rows.
 */
export async function recordAudit(input: AuditInput): Promise<Result<AuditEntry>> {
  const admin = getAdminSupabase();
  if (!admin) {
    const error = new AppError("CRM_AUDIT_WRITE_FAILED", {
      detail: {
        reason: "The service-role audit writer is not configured",
        tenantId: input.tenantId ?? null,
      },
    });
    await logAuditFailure(error, input.tenantId ?? null, input.module ?? null);
    return { ok: false, error };
  }

  const result = await query<AuditEntry>(
    () =>
      admin
        .rpc("audit_log_insert", {
          p_tenant_id: input.tenantId ?? null,
          p_actor_id: input.actorId,
          p_actor_role: input.actorRole,
          p_action: input.action,
          p_target_type: input.targetType ?? null,
          p_target_id: input.targetId ?? null,
          p_detail: input.detail ?? {},
        })
        .single<AuditEntry>(),
    "CRM_AUDIT_WRITE_FAILED",
  );
  if (!result.ok) {
    await logAuditFailure(result.error, input.tenantId ?? null, input.module ?? null);
  }
  return result;
}

/**
 * An action a person started must never report success without its audit row.
 * The writer logs the failure, then this throws so the caller's catch reports it.
 */
export async function recordAuditOrThrow(input: AuditInput): Promise<void> {
  const result = await recordAudit(input);
  if (!result.ok) throw result.error;
}

const SQL_AUDIT_MARKER = "CRM_AUDIT_WRITE_FAILED";

/**
 * SQL functions mark a failed audit insert with this message because their
 * error is otherwise indistinguishable from a role or validation failure.
 * Mapping it here gives every RPC path one logging decision and one health row.
 * The SQLSTATE is checked as well as the message so a business error that
 * merely quotes the code cannot be mistaken for the marker.
 */
export async function mapSqlAuditFailure<T>(
  result: Result<T>,
  tenantId: string | null,
  module: string | null = null,
): Promise<Result<T>> {
  if (result.ok) return result;
  if (
    result.error.detail.databaseCode !== "P0001" ||
    result.error.detail.thrown !== SQL_AUDIT_MARKER
  ) {
    return result;
  }

  const error = new AppError("CRM_AUDIT_WRITE_FAILED", {
    detail: { ...result.error.detail, tenantId },
  });
  await logAuditFailure(error, tenantId, module);
  return { ok: false, error };
}

/**
 * Praxis admin staff read: the audit screen can show every business, and RLS
 * admits only a praxis_admin to audit_log. The client detail passes a tenantId.
 */
export async function listAudit(
  supabase: SupabaseClient,
  filters: { tenantId?: string; action?: string } = {},
): Promise<Result<AuditEntry[]>> {
  return query<AuditEntry[]>(() => {
    let request = supabase
      .from("audit_log")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
    if (filters.tenantId) request = request.eq("tenant_id", filters.tenantId);
    if (filters.action) request = request.eq("action", filters.action);
    return request;
  });
}
