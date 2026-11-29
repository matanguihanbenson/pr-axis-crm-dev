import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { logAuditFailure } from "@/lib/errors/log";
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
};

/**
 * Append-only. Kept private so every app-level write goes through the logging
 * helpers. SQL functions write their own audit rows outside this boundary.
 */
async function recordAudit(
  supabase: SupabaseClient,
  input: AuditInput,
): Promise<Result<AuditEntry>> {
  return query<AuditEntry>(
    () =>
      supabase
        .from("audit_log")
        .insert({
          tenant_id: input.tenantId ?? null,
          actor_id: input.actorId,
          actor_role: input.actorRole,
          action: input.action,
          target_type: input.targetType ?? null,
          target_id: input.targetId ?? null,
          detail: input.detail ?? {},
        })
        .select("*")
        .single<AuditEntry>(),
    "CRM_AUDIT_WRITE_FAILED",
  );
}

/**
 * Logs a failed insert for callers that need to keep their redirect or
 * client-safe message. Callers that should abort use the throw helper.
 */
export async function recordAuditOrLog(
  supabase: SupabaseClient,
  input: AuditInput,
): Promise<Result<AuditEntry>> {
  const result = await recordAudit(supabase, input);
  if (!result.ok) await logAuditFailure(result.error, input.tenantId ?? null);
  return result;
}

/**
 * An action a person started must never report success without its audit row.
 * The helper logs the failure, then this throws so the caller's catch reports it.
 */
export async function recordAuditOrThrow(
  supabase: SupabaseClient,
  input: AuditInput,
): Promise<void> {
  const result = await recordAuditOrLog(supabase, input);
  if (!result.ok) throw result.error;
}

/**
 * SQL functions mark a failed audit insert with this message because their
 * error is otherwise indistinguishable from a role or validation failure.
 * Mapping it here gives every RPC path one logging decision and one health row.
 */
export async function mapSqlAuditFailure<T>(
  result: Result<T>,
  tenantId: string | null,
): Promise<Result<T>> {
  if (result.ok) return result;

  const marker = String(result.error.detail.thrown ?? "");
  if (!marker.includes("CRM_AUDIT_WRITE_FAILED")) return result;

  const error = new AppError("CRM_AUDIT_WRITE_FAILED", {
    detail: { ...result.error.detail, tenantId },
  });
  await logAuditFailure(error, tenantId);
  return { ok: false, error };
}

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
