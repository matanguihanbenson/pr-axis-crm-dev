import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError, databaseErrorDetail } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { coarseIp } from "@/lib/auth/coarse-ip";
import { ok, query, type Result } from "./result";

export type SignInEventResult = "signed_in" | "failed";

export type SignInEventRow = {
  id: string;
  result: SignInEventResult;
  user_agent: string | null;
  created_at: string;
};

export type AccountSessionRow = {
  id: string;
  user_agent: string | null;
  ip: string | null;
  created_at: string;
  updated_at: string;
};

type ProfileAccount = {
  id: string;
  tenant_id: string | null;
  active_tenant_id: string | null;
};

function storeError(cause: { message: string; code?: string; details?: string; hint?: string }) {
  return new AppError("CRM_DATA_FAILED", { detail: databaseErrorDetail(cause) });
}

export async function listAccountSessions(
  admin: SupabaseClient,
  userId: string,
): Promise<Result<AccountSessionRow[]>> {
  const { data, error } = await admin.rpc("list_user_sessions", { p_user_id: userId });
  if (error) return { ok: false, error: storeError(error) };
  return ok((data ?? []) as AccountSessionRow[]);
}

export async function revokeAccountSession(
  admin: SupabaseClient,
  userId: string,
  sessionId: string,
): Promise<Result<number>> {
  const { data, error } = await admin.rpc("revoke_user_session", {
    p_user_id: userId,
    p_session_id: sessionId,
  });
  if (error) return { ok: false, error: storeError(error) };
  return ok(typeof data === "number" ? data : 0);
}

export async function revokeOtherAccountSessions(
  admin: SupabaseClient,
  userId: string,
  keepSessionId: string,
): Promise<Result<number>> {
  const { data, error } = await admin.rpc("revoke_other_user_sessions", {
    p_user_id: userId,
    p_keep_session_id: keepSessionId,
  });
  if (error) return { ok: false, error: storeError(error) };
  return ok(typeof data === "number" ? data : 0);
}

export async function listOwnSignInEvents(
  supabase: SupabaseClient,
  tenantId: string,
  userId: string,
  limit = 20,
): Promise<Result<SignInEventRow[]>> {
  return query<SignInEventRow[]>(
    () =>
      supabase
        .from("sign_in_events")
        .select("id, result, user_agent, created_at")
        .eq("tenant_id", tenantId)
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(limit),
    "CRM_DATA_FAILED",
  );
}

export async function resolveSignInAccountByEmail(
  admin: SupabaseClient,
  email: string,
): Promise<{ userId: string; tenantId: string } | null> {
  const { data } = await admin
    .from("profiles")
    .select("id, tenant_id, active_tenant_id")
    .eq("email", email.trim().toLowerCase())
    .maybeSingle<ProfileAccount>();
  return accountFromProfile(data);
}

export async function resolveSignInAccountById(
  admin: SupabaseClient,
  userId: string,
): Promise<{ userId: string; tenantId: string } | null> {
  const { data } = await admin
    .from("profiles")
    .select("id, tenant_id, active_tenant_id")
    .eq("id", userId)
    .maybeSingle<ProfileAccount>();
  return accountFromProfile(data);
}

function accountFromProfile(profile: ProfileAccount | null): { userId: string; tenantId: string } | null {
  if (!profile) return null;
  const tenantId = profile.active_tenant_id ?? profile.tenant_id;
  if (!tenantId) return null;
  return { userId: profile.id, tenantId };
}

export async function recordSignInEvent(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    userId: string;
    result: SignInEventResult;
    userAgent: string | null;
    ip: string;
  },
): Promise<Result<true>> {
  const { error } = await admin.from("sign_in_events").insert({
    tenant_id: input.tenantId,
    user_id: input.userId,
    result: input.result,
    user_agent: input.userAgent ? input.userAgent.slice(0, 512) : null,
    ip_prefix: coarseIp(input.ip),
  });
  if (error) return { ok: false, error: storeError(error) };
  return ok(true);
}

/**
 * Record one sign-in event without ever failing the sign-in itself. A write
 * error becomes one health event.
 */
export async function recordSignInEventSafely(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    userId: string;
    result: SignInEventResult;
    userAgent: string | null;
    ip: string;
  },
): Promise<void> {
  try {
    const recorded = await recordSignInEvent(admin, input);
    if (!recorded.ok) await logHealthEvent(admin, recorded.error, { module: "auth" });
  } catch (cause) {
    await logHealthEvent(
      admin,
      new AppError("CRM_DATA_FAILED", {
        detail: {
          stage: "sign-in-event",
          reason: cause instanceof Error ? cause.message : "unknown",
        },
      }),
      { module: "auth" },
    );
  }
}

export async function pruneSignInEvents(
  admin: SupabaseClient,
  keepDays = 90,
): Promise<Result<number>> {
  const { data, error } = await admin.rpc("prune_sign_in_events", { p_keep_days: keepDays });
  if (error) return { ok: false, error: storeError(error) };
  return ok(typeof data === "number" ? data : 0);
}
