import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError, databaseErrorDetail } from "@/lib/errors";
import { ok, type Result } from "@/lib/db/result";
import { canonicalAddress } from "@/lib/http/address";
import { getAdminSupabase } from "@/lib/supabase/admin";

const WINDOW_MS = 15 * 60 * 1000;
const RETENTION_MS = 24 * 60 * 60 * 1000;
const EMAIL_LIMIT = 5;
const IP_LIMIT = 20;
/** SEC-103. The sign-in lock counts the email and the address together. */
const PAIR_LIMIT = 5;

export const CAPTCHA_AFTER_FAILURES = 3;

export type LoginAttempt = { email: string; ip: string };
/** Used by sign-up, which still counts one email and one address separately. */
export type LoginLockoutReason = "email" | "ip";
/** Sign-in locks one email on one address, or one address across emails. */
export type SignInLockoutReason = "pair" | "ip";
export type LoginAttemptCounts = {
  emailCount: number;
};
export type LoginAttemptState = {
  emailCount: number;
  lockout: LoginLockoutReason | null;
};
export type SignInAttemptState = {
  emailCount: number;
  lockout: SignInLockoutReason | null;
};

function normalize(input: LoginAttempt): LoginAttempt {
  return {
    email: input.email.trim().toLowerCase(),
    ip: canonicalAddress(input.ip),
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

function sinceIso(): string {
  return new Date(Date.now() - WINDOW_MS).toISOString();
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

async function countPairSince(
  admin: SupabaseClient,
  attempt: LoginAttempt,
  since: string,
): Promise<Result<number>> {
  const { count, error } = await admin
    .from("login_attempts")
    .select("id", { count: "exact", head: true })
    .eq("email", attempt.email)
    .eq("ip", attempt.ip)
    .gte("attempted_at", since);

  if (error) return { ok: false, error: storeFailure("count_failed", error) };
  return ok(count ?? 0);
}

/**
 * Sign-up quota: 5 rows for one email and 20 for one address in 15 minutes.
 * The keys are prefixed by the caller, so sign-in rows never count here.
 */
export async function readLoginAttemptState(
  input: LoginAttempt,
): Promise<Result<LoginAttemptState>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: storeFailure("service_role_unavailable") };

  const attempt = normalize(input);
  const since = sinceIso();
  const [emailCount, ipCount] = await Promise.all([
    countSince(admin, "email", attempt.email, since),
    countSince(admin, "ip", attempt.ip, since),
  ]);

  if (!emailCount.ok) return emailCount;
  if (!ipCount.ok) return ipCount;

  const lockout =
    emailCount.data >= EMAIL_LIMIT
      ? "email"
      : ipCount.data >= IP_LIMIT
        ? "ip"
        : null;
  return ok({ emailCount: emailCount.data, lockout });
}

/**
 * SEC-103. A sign-in is locked only when this email has failed too often from
 * this same address, so another address can still sign the member in, or when
 * this address has failed too often across every email. The email count is
 * still read, because the CAPTCHA step needs it.
 */
export async function readSignInAttemptState(
  input: LoginAttempt,
): Promise<Result<SignInAttemptState>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: storeFailure("service_role_unavailable") };

  const attempt = normalize(input);
  const since = sinceIso();
  const [emailCount, pairCount, ipCount] = await Promise.all([
    countSince(admin, "email", attempt.email, since),
    countPairSince(admin, attempt, since),
    countSince(admin, "ip", attempt.ip, since),
  ]);

  if (!emailCount.ok) return emailCount;
  if (!pairCount.ok) return pairCount;
  if (!ipCount.ok) return ipCount;

  const lockout =
    pairCount.data >= PAIR_LIMIT
      ? "pair"
      : ipCount.data >= IP_LIMIT
        ? "ip"
        : null;
  return ok({ emailCount: emailCount.data, lockout });
}

/**
 * The function inserts and counts in one transaction under a per-email lock.
 * Parallel attempts already past the pre-check can still reach Auth before
 * their inserts land; the returned counts are the authoritative post-insert
 * state for this attempt.
 */
export async function recordLoginAttempt(input: LoginAttempt): Promise<Result<LoginAttemptCounts>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: storeFailure("service_role_unavailable") };

  const attempt = normalize(input);
  const { data, error } = await admin
    .rpc("record_login_attempt", { p_email: attempt.email, p_ip: attempt.ip })
    .single<{ email_count: number }>();

  if (error) return { ok: false, error: storeFailure("insert_failed", error) };

  // Best effort: a failed cleanup must not stop the attempt from being counted.
  await admin
    .from("login_attempts")
    .delete()
    .lt("attempted_at", new Date(Date.now() - RETENTION_MS).toISOString());

  return ok({ emailCount: data.email_count });
}

export async function clearFailedLoginAttempts(email: string): Promise<Result<number>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: storeFailure("service_role_unavailable") };

  const { data, error } = await admin
    .from("login_attempts")
    .delete()
    .eq("email", normalize({ email, ip: "unknown" }).email)
    .select("id");
  if (error) return { ok: false, error: storeFailure("delete_failed", error) };

  return ok(data?.length ?? 0);
}
