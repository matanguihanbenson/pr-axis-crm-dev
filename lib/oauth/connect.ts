import "server-only";

import { recordAudit } from "@/lib/db/audit";
import {
  clearConnectionTokens,
  getConnectionTokens,
  saveConnectionTokens,
  type ConnectionScope,
} from "@/lib/db/connections";
import { AppError, type ErrorCode } from "@/lib/errors";
import { adapterFor } from "@/lib/providers/adapters";
import type { OAuthTokens } from "@/lib/providers/adapter";
import { getProvider } from "@/lib/providers/registry";
import { getAdminSupabase } from "@/lib/supabase/admin";

/** One binding path for Connect and for the manual option, tenant or platform. */

function auditClient() {
  const admin = getAdminSupabase();
  if (!admin) throw new AppError("CRM_CONFIG_MISSING");
  return admin;
}

export async function auditConnection(input: {
  action: string;
  actorId: string;
  actorRole: string;
  scope: ConnectionScope;
  provider: string;
  detail?: Record<string, unknown>;
}): Promise<void> {
  await recordAudit(auditClient(), {
    tenantId: input.scope.kind === "tenant" ? input.scope.tenantId : null,
    actorId: input.actorId,
    actorRole: input.actorRole,
    action: input.action,
    targetType: "provider_connection",
    detail: {
      provider: input.provider,
      scope: input.scope.kind === "platform" ? "platform" : input.scope.tenantId,
      ...input.detail,
    },
  });
}

export async function assertProviderUsable(slug: string): Promise<void> {
  const provider = await getProvider(slug);
  if (!provider || provider.status === "coming_soon" || provider.status === "unavailable") {
    throw new AppError("CRM_PROVIDER_UNAVAILABLE", {
      detail: { provider: slug, statusMessage: provider?.statusMessage ?? null },
    });
  }
  if (!adapterFor(slug)) {
    throw new AppError("CRM_PROVIDER_UNAVAILABLE", {
      detail: { provider: slug, reason: "The registry row has no adapter file." },
    });
  }
}

/**
 * Fetch the identity, revoke the previous connection where the provider
 * supports it, and store the new binding. A mismatch stores nothing.
 */
export async function completeConnection(input: {
  provider: string;
  scope: ConnectionScope;
  tokens: OAuthTokens;
  expectedAccount?: string | null;
  actorId: string;
  actorRole: string;
}): Promise<{ accountLabel: string }> {
  await assertProviderUsable(input.provider);
  const adapter = adapterFor(input.provider);
  if (!adapter) throw new AppError("CRM_PROVIDER_UNAVAILABLE");

  const identity = await adapter.fetchIdentity(input.tokens);

  const expected = input.expectedAccount?.trim().toLowerCase();
  if (expected && identity.label.toLowerCase() !== expected) {
    await auditConnection({
      action: "provider_connection_identity_mismatch",
      actorId: input.actorId,
      actorRole: input.actorRole,
      scope: input.scope,
      provider: input.provider,
      detail: { expected, connected: identity.label },
    });
    throw new AppError("CRM_OAUTH_IDENTITY_MISMATCH", {
      detail: { provider: input.provider },
    });
  }

  const previous = await getConnectionTokens(input.scope, input.provider);
  if (previous && adapter.revoke) {
    try {
      await adapter.revoke(previous);
    } catch {
      // Revocation is best effort: the local binding still moves to the new
      // tokens, and the audit row records that the old one may survive.
      await auditConnection({
        action: "provider_connection_revoke_failed",
        actorId: input.actorId,
        actorRole: input.actorRole,
        scope: input.scope,
        provider: input.provider,
      });
    }
  }

  await saveConnectionTokens(
    input.scope,
    input.provider,
    input.tokens,
    identity,
    input.actorId,
  );

  await auditConnection({
    action: previous ? "provider_connection_reconnected" : "provider_connection_created",
    actorId: input.actorId,
    actorRole: input.actorRole,
    scope: input.scope,
    provider: input.provider,
    detail: { account: identity.label, replaced: Boolean(previous) },
  });

  return { accountLabel: identity.label };
}

export async function disconnectConnection(input: {
  provider: string;
  scope: ConnectionScope;
  actorId: string;
  actorRole: string;
}): Promise<void> {
  const adapter = adapterFor(input.provider);
  const tokens = await getConnectionTokens(input.scope, input.provider);

  let revokeFailed = false;
  if (tokens && adapter?.revoke) {
    try {
      await adapter.revoke(tokens);
    } catch {
      revokeFailed = true;
    }
  }

  await clearConnectionTokens(input.scope, input.provider, input.actorId);

  await auditConnection({
    action: "provider_connection_disconnected",
    actorId: input.actorId,
    actorRole: input.actorRole,
    scope: input.scope,
    provider: input.provider,
    detail: { revokeFailed },
  });
}

export function providerErrorMessage(cause: unknown): string {
  if (cause instanceof AppError) {
    const field = cause.detail.field;
    if (typeof field === "string" && typeof cause.detail.reason === "string") {
      return cause.detail.reason;
    }
    if (cause.code === "CRM_OAUTH_IDENTITY_MISMATCH") {
      return "That is not the expected account. Connect the right one and try again.";
    }
    if (cause.code === "CRM_PROVIDER_UNAVAILABLE") {
      return typeof cause.detail.statusMessage === "string" && cause.detail.statusMessage
        ? cause.detail.statusMessage
        : "This integration is not available yet.";
    }
    if (cause.code === "CRM_CONFIG_MISSING") {
      return "The provider app is not set up yet. Ask pr-axis to finish Provider apps in Settings.";
    }
  }
  return "That connection did not complete. Try again.";
}

export type FailureCode = ErrorCode;
