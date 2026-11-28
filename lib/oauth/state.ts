import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { AppError } from "@/lib/errors";
import type { ConnectionScope } from "@/lib/db/connections";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * Single-use, cryptographically random state records with PKCE. The state is
 * stored before the user leaves and consumed once on the callback; a reused,
 * expired or forged value binds nothing.
 */

export type OAuthState = {
  state: string;
  userId: string;
  scope: ConnectionScope;
  provider: string;
  returnTo: string;
  codeVerifier: string;
  connectLinkId: string | null;
  expectedAccount: string | null;
};

export function base64url(buffer: Buffer): string {
  return buffer.toString("base64url");
}

export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = base64url(randomBytes(32));
  const challenge = base64url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

export async function createOAuthState(input: {
  userId: string;
  scope: ConnectionScope;
  provider: string;
  returnTo: string;
  connectLinkId?: string | null;
  expectedAccount?: string | null;
}): Promise<{ state: string; challenge: string }> {
  const admin = getAdminSupabase();
  if (!admin) throw new AppError("CRM_CONFIG_MISSING");

  const { verifier, challenge } = createPkcePair();
  const state = base64url(randomBytes(32));

  const { error } = await admin.from("oauth_states").insert({
    state,
    user_id: input.userId,
    scope: input.scope.kind === "platform" ? "platform" : input.scope.tenantId,
    provider: input.provider,
    return_to: input.returnTo,
    code_verifier: verifier,
    connect_link_id: input.connectLinkId ?? null,
    expected_account: input.expectedAccount?.trim() || null,
  });
  if (error) {
    throw new AppError("CRM_VALIDATION_FAILED", { detail: { reason: error.message } });
  }

  return { state, challenge };
}

/**
 * Look the state up and mark it used in the same update, so two callbacks
 * racing on one state cannot both win.
 */
export async function consumeOAuthState(state: string): Promise<OAuthState> {
  const admin = getAdminSupabase();
  if (!admin) throw new AppError("CRM_CONFIG_MISSING");

  const { data } = await admin
    .from("oauth_states")
    .select("*")
    .eq("state", state)
    .maybeSingle<{
      state: string;
      user_id: string;
      scope: string;
      provider: string;
      return_to: string;
      code_verifier: string | null;
      connect_link_id: string | null;
      expected_account: string | null;
      created_at: string;
      used: boolean;
    }>();

  if (!data) throw new AppError("CRM_OAUTH_STATE_INVALID", { detail: { reason: "missing" } });
  if (data.used) throw new AppError("CRM_OAUTH_STATE_INVALID", { detail: { reason: "used" } });

  const age = Date.now() - new Date(data.created_at).getTime();
  if (age > 10 * 60 * 1000) {
    throw new AppError("CRM_OAUTH_STATE_INVALID", { detail: { reason: "expired" } });
  }

  const marked = await admin
    .from("oauth_states")
    .update({ used: true })
    .eq("state", state)
    .eq("used", false)
    .select("state")
    .maybeSingle<{ state: string }>();

  if (!marked.data) {
    throw new AppError("CRM_OAUTH_STATE_INVALID", { detail: { reason: "already_consumed" } });
  }

  return {
    state: data.state,
    userId: data.user_id,
    scope:
      data.scope === "platform"
        ? { kind: "platform" }
        : { kind: "tenant", tenantId: data.scope },
    provider: data.provider,
    returnTo: data.return_to,
    codeVerifier: data.code_verifier ?? "",
    connectLinkId: data.connect_link_id,
    expectedAccount: data.expected_account,
  };
}

/** Called from the connect routes; the platform has no cron in v1. */
export async function cleanupExpiredStates(): Promise<void> {
  const admin = getAdminSupabase();
  if (!admin) return;
  await admin.rpc("cleanup_oauth_states");
}
