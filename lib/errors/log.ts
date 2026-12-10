import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { toAppError, userMessage, type AppError } from "./index";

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
): Promise<string | null> {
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

  if (!admin) return null;

  try {
    // A tenant-less failure must only merge with another tenant-less row; a
    // missing filter would attribute it to whichever tenant row was open.
    let openQuery = admin
      .from("health_events")
      .select("id, occurrences, module")
      .eq("code", error.code)
      .is("resolved_at", null);
    openQuery = context.tenantId
      ? openQuery.eq("tenant_id", context.tenantId)
      : openQuery.is("tenant_id", null);
    const { data: open } = await openQuery.limit(1).maybeSingle();

    if (open) {
      await admin
        .from("health_events")
        .update({
          last_seen_at: payload.last_seen_at,
          occurrences: (open.occurrences as number) + 1,
          module: payload.module ?? open.module ?? null,
          // The newest cause must replace the first one, or an open row keeps
          // reporting a failure the admin has already moved past.
          message: payload.message,
          severity: payload.severity,
          detail: payload.detail,
        })
        .eq("id", open.id as string);
      return open.id as string;
    }

    // The id comes back so a page can quote it. A failed insert reports null,
    // and only that null stops the page from saying the error was logged.
    const { data, error: insertError } = await admin
      .from("health_events")
      .insert(payload)
      .select("id")
      .single();
    if (insertError || !data) return null;
    return data.id as string;
  } catch (cause) {
    // Logging must never take down the request that raised the error.
    console.error("[health_event_write_failed]", toAppError(cause).message);
    return null;
  }
}

/**
 * Owns the service-role lookup, the health event and the plain sentence the
 * client sees for the code, so an action cannot log without a safe message or
 * build a message without a log.
 */
export async function failAction(
  error: AppError,
  context: { tenantId?: string | null; module?: string | null; workflow?: string | null } = {},
  fallback?: string,
): Promise<string> {
  await logHealthEvent(getAdminSupabase(), error, context);
  return userMessage(error.code, fallback);
}

/**
 * A missing audit row is critical wherever it happens, so it is logged the same
 * way. The six client surfaces pass their name; admin and system paths stay
 * unnamed rather than borrowing a surface they do not own.
 */
export async function logAuditFailure(
  error: AppError,
  tenantId: string | null,
  module: string | null = null,
): Promise<void> {
  await logHealthEvent(getAdminSupabase(), error, { tenantId, module });
}
