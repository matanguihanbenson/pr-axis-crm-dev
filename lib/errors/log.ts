import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { toAppError, type AppError } from "./index";

/**
 * Write one health event and mirror it to the server log. Every error a user
 * can see goes through here, so the admin health view always has the record.
 * Duplicate codes for the same tenant increment `occurrences` instead of
 * creating a new open row.
 */
export async function logHealthEvent(
  admin: SupabaseClient | null,
  error: AppError,
  context: { tenantId?: string | null; module?: string | null; workflow?: string | null } = {},
): Promise<void> {
  const payload = {
    tenant_id: context.tenantId ?? null,
    code: error.code,
    module: context.module ?? error.module,
    workflow: context.workflow ?? error.workflow,
    severity: error.severity,
    message: error.message,
    detail: error.detail,
    first_seen_at: new Date().toISOString(),
    last_seen_at: new Date().toISOString(),
  };

  console.error(`[${error.code}] ${error.message}`, error.detail);

  if (!admin) return;

  try {
    const { data: open } = await admin
      .from("health_events")
      .select("id, occurrences")
      .eq("code", error.code)
      .is("resolved_at", null)
      .match(context.tenantId ? { tenant_id: context.tenantId } : {})
      .limit(1)
      .maybeSingle();

    if (open) {
      await admin
        .from("health_events")
        .update({
          last_seen_at: payload.last_seen_at,
          occurrences: (open.occurrences as number) + 1,
          detail: payload.detail,
        })
        .eq("id", open.id as string);
      return;
    }

    await admin.from("health_events").insert(payload);
  } catch (cause) {
    // Logging must never take down the request that raised the error.
    console.error("[health_event_write_failed]", toAppError(cause).message);
  }
}

/** Owns the service-role lookup so action code does not import the admin client just to log. */
export async function logActionFailure(
  error: AppError,
  context: { tenantId?: string | null; module?: string | null; workflow?: string | null } = {},
): Promise<void> {
  await logHealthEvent(getAdminSupabase(), error, context);
}

/** A missing audit row is critical wherever it happens, so it is logged the same way. */
export async function logAuditFailure(error: AppError, tenantId: string | null): Promise<void> {
  await logActionFailure(error, { tenantId });
}
