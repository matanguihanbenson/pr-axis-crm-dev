import "server-only";

import { recordAudit } from "@/lib/db/audit";
import {
  getConnectionTokens,
  markNeedsReconnect,
  saveConnectionTokens,
  type ConnectionScope,
} from "@/lib/db/connections";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { adapterFor } from "@/lib/providers/adapters";
import type { OAuthTokens } from "@/lib/providers/adapter";
import { getAdminSupabase } from "@/lib/supabase/admin";

/** Five minutes before expiry the token is refreshed, never earlier. */
const REFRESH_WINDOW_MS = 5 * 60 * 1000;

function expiresSoon(tokens: OAuthTokens): boolean {
  if (!tokens.expiresAt) return false;
  return new Date(tokens.expiresAt).getTime() - Date.now() < REFRESH_WINDOW_MS;
}

function isUnauthorized(cause: unknown): boolean {
  return (
    cause instanceof AppError && cause.detail.httpStatus === 401
  );
}

async function notifyOwner(scope: ConnectionScope, provider: string): Promise<void> {
  const admin = getAdminSupabase();
  if (!admin) return;

  await logHealthEvent(
    admin,
    new AppError("CRM_CONNECTION_NEEDS_RECONNECT", { detail: { provider, scope } }),
    { tenantId: scope.kind === "tenant" ? scope.tenantId : null },
  );

  await recordAudit(admin, {
    tenantId: scope.kind === "tenant" ? scope.tenantId : null,
    actorId: "00000000-0000-0000-0000-000000000000",
    actorRole: "system",
    action: "provider_connection_refresh_failed",
    targetType: "provider_connection",
    detail: { provider, scope: scope.kind === "platform" ? "platform" : scope.tenantId },
  });
}

async function refresh(
  scope: ConnectionScope,
  provider: string,
  tokens: OAuthTokens,
): Promise<OAuthTokens | null> {
  const adapter = adapterFor(provider);
  if (!adapter?.refreshTokens) return null;
  try {
    const next = await adapter.refreshTokens(tokens);
    await saveConnectionTokens(scope, provider, next, undefined, "system");
    return next;
  } catch {
    await markNeedsReconnect(scope, provider);
    await notifyOwner(scope, provider);
    return null;
  }
}

/**
 * The access token for a provider call. Refreshes silently when the token is
 * near expiry; a refresh failure marks the connection needs_reconnect and the
 * caller gets null so the feature can show its reconnect message.
 */
export async function accessTokenFor(
  scope: ConnectionScope,
  provider: string,
): Promise<string | null> {
  const tokens = await getConnectionTokens(scope, provider);
  if (!tokens) return null;
  if (!expiresSoon(tokens)) return tokens.accessToken;

  const next = await refresh(scope, provider, tokens);
  return next?.accessToken ?? null;
}

/**
 * Run one provider call with the lazy refresh rule: refresh before the call
 * when the token is near expiry, and on a 401 refresh once and retry once.
 */
export async function withProviderAccess<T>(
  scope: ConnectionScope,
  provider: string,
  call: (accessToken: string) => Promise<T>,
): Promise<T> {
  const token = await accessTokenFor(scope, provider);
  if (!token) {
    throw new AppError("CRM_CONNECTION_NEEDS_RECONNECT", { detail: { provider } });
  }

  try {
    return await call(token);
  } catch (cause) {
    if (!isUnauthorized(cause)) throw cause;

    const tokens = await getConnectionTokens(scope, provider);
    if (!tokens) throw cause;
    const next = await refresh(scope, provider, tokens);
    if (!next) throw cause;
    return call(next.accessToken);
  }
}
