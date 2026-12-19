import "server-only";

import { AppError, databaseErrorDetail } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { ok, type Result } from "./result";

/**
 * The durable route budget (SEC-304). One count per scope and key, held in the
 * database, so every instance shares it and a deploy does not reset it. A
 * caller must refuse the request when this fails: a store that cannot count
 * cannot tell a flood from normal traffic.
 */
export type RequestAttempt = {
  allowed: boolean;
  count: number;
  retryAfterSeconds: number;
};

function storeFailure(reason: string, cause?: unknown): AppError {
  return new AppError("CRM_CONFIG_MISSING", {
    detail:
      cause === undefined
        ? { reason, scope: "request_attempt", surface: "request guard" }
        : {
            reason,
            scope: "request_attempt",
            surface: "request guard",
            ...databaseErrorDetail(
              cause as { message: string; code?: string; details?: string; hint?: string },
            ),
          },
  });
}

export async function recordRequestAttempt(
  scope: string,
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<Result<RequestAttempt>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: storeFailure("service_role_unavailable") };

  const { data, error } = await admin
    .rpc("record_request_attempt", {
      p_scope: scope,
      p_key: key.trim() || "unknown",
      p_window_seconds: windowSeconds,
      p_limit: limit,
    })
    .single<{
      allowed: boolean;
      attempt_count: number;
      retry_after_seconds: number | null;
    }>();

  if (error) return { ok: false, error: storeFailure("record_failed", error) };

  return ok({
    allowed: data.allowed,
    count: data.attempt_count,
    retryAfterSeconds: Number(data.retry_after_seconds ?? 0),
  });
}
