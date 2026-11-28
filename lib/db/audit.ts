import type { SupabaseClient } from "@supabase/supabase-js";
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

/** Append-only. There is no update or delete path for the audit log. */
export async function recordAudit(
  supabase: SupabaseClient,
  input: AuditInput,
): Promise<Result<AuditEntry>> {
  return query<AuditEntry>(() =>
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
  );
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
