import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError, databaseErrorDetail } from "@/lib/errors";
import { ok, type Result } from "@/lib/db/result";
import { getAdminSupabase } from "@/lib/supabase/admin";

const WINDOW_MS = 15 * 60 * 1000;
const RETENTION_MS = 24 * 60 * 60 * 1000;
const EMAIL_LIMIT = 5;
const IP_LIMIT = 20;

export type LoginAttempt = { email: string; ip: string };
export type LoginLockoutReason = "email" | "ip";

function normalize(input: LoginAttempt): LoginAttempt {
  return {
    email: input.email.trim().toLowerCase(),
    ip: input.ip.trim() || "unknown",
  };
}

function storeFailure(reason: string, cause?: unknown): AppError {
  return new AppError("CRM_LOGIN_ATTEMPT_STORE_FAILED", {
    detail:
      cause === undefined
        ? { reason }
        : {
            reason,
            ...databaseErrorDetail(
              cause as { message: string; code?: string; details?: string; hint?: string },
            ),
          },
  });
}

async function countSince(
  admin: SupabaseClient,
  column: "email" | "ip",
  value: string,
  since: string,
): Promise<Result<number>> {
  const { count, error } = await admin
    .from("login_attempts")
    .select("id", { count: "exact", head: true })
    .eq(column, value)
    .gte("attempted_at", since);

  if (error) return { ok: false, error: storeFailure("count_failed", error) };
  return ok(count ?? 0);
}

/**
 * A read failure returns an error so the caller can fail open and log it. A
 * successful read returns the reason, or null when the window is below both
 * thresholds.
 */
export async function isLoginLockedOut(
  input: LoginAttempt,
): Promise<Result<LoginLockoutReason | null>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: storeFailure("service_role_unavailable") };

  const attempt = normalize(input);
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  const [emailCount, ipCount] = await Promise.all([
    countSince(admin, "email", attempt.email, since),
    countSince(admin, "ip", attempt.ip, since),
  ]);

  if (!emailCount.ok) return emailCount;
  if (!ipCount.ok) return ipCount;
  if (emailCount.data >= EMAIL_LIMIT) return ok("email");
  if (ipCount.data >= IP_LIMIT) return ok("ip");
  return ok(null);
}

export async function recordFailedLoginAttempt(input: LoginAttempt): Promise<Result<null>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: storeFailure("service_role_unavailable") };

  const attempt = normalize(input);
  const { error } = await admin.from("login_attempts").insert({
    email: attempt.email,
    ip: attempt.ip,
  });
  if (error) return { ok: false, error: storeFailure("insert_failed", error) };

  // Best effort: a failed cleanup must not stop the attempt from being counted.
  await admin
    .from("login_attempts")
    .delete()
    .lt("attempted_at", new Date(Date.now() - RETENTION_MS).toISOString());

  return ok(null);
}

export async function clearFailedLoginAttempts(email: string): Promise<Result<null>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: storeFailure("service_role_unavailable") };

  const { error } = await admin
    .from("login_attempts")
    .delete()
    .eq("email", normalize({ email, ip: "unknown" }).email);
  if (error) return { ok: false, error: storeFailure("delete_failed", error) };

  return ok(null);
}
