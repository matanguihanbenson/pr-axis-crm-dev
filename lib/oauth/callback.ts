import "server-only";

import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/db/audit";
import { completeConnection, providerErrorMessage } from "@/lib/oauth/connect";
import { getOAuthSession } from "@/lib/oauth/request-session";
import { consumeOAuthState, type OAuthState } from "@/lib/oauth/state";
import { adapterFor } from "@/lib/providers/adapters";
import { getProvider } from "@/lib/providers/registry";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { createRateLimiter } from "@/lib/utils/rate-limit";

/** 10 callbacks per minute per IP (OAuth connect spec section 13). */
const callbacksPerIp = createRateLimiter(10, 60 * 1000);

function ipOf(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "local"
  );
}

function withMessage(path: string, key: string, value: string): string {
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}${key}=${encodeURIComponent(value)}`;
}

async function auditFailure(
  provider: string,
  state: OAuthState | null,
  reason: string,
): Promise<void> {
  const admin = getAdminSupabase();
  if (!admin) return;
  await recordAudit(admin, {
    tenantId: state?.scope.kind === "tenant" ? state.scope.tenantId : null,
    actorId: state?.userId ?? "00000000-0000-0000-0000-000000000000",
    actorRole: "system",
    action: "provider_connection_callback_failed",
    targetType: "provider_connection",
    detail: { provider, reason },
  });
}

/**
 * The one redirect callback handler, shared by Google and Meta. The state is
 * consumed before anything else, scope comes from the record, and the initiator
 * must still be the signed-in user.
 */
export async function handleRedirectCallback(
  request: Request,
  providerSlug: string,
): Promise<NextResponse> {
  const url = new URL(request.url);
  const home = "/settings";

  if (callbacksPerIp(ipOf(request))) {
    return NextResponse.json(
      { error: "Too many connection attempts. Wait a minute and try again." },
      { status: 429 },
    );
  }

  let state: OAuthState;
  try {
    state = await consumeOAuthState(url.searchParams.get("state") ?? "");
  } catch {
    await auditFailure(providerSlug, null, "invalid_state");
    return NextResponse.redirect(new URL(withMessage(home, "connect_error", "1"), url.origin));
  }

  if (state.provider !== providerSlug) {
    await auditFailure(providerSlug, state, "provider_mismatch");
    return NextResponse.redirect(
      new URL(withMessage(state.returnTo, "connect_error", "1"), url.origin),
    );
  }

  const providerError =
    url.searchParams.get("error_description") ?? url.searchParams.get("error");
  const code = url.searchParams.get("code");
  if (providerError || !code) {
    await auditFailure(providerSlug, state, providerError ? "provider_error" : "missing_code");
    return NextResponse.redirect(
      new URL(
        withMessage(
          state.returnTo,
          "connect_error",
          providerError ?? "The provider did not return a code. Try again.",
        ),
        url.origin,
      ),
    );
  }

  const session = await getOAuthSession();
  if (!session || session.userId !== state.userId) {
    await auditFailure(providerSlug, state, "session_mismatch");
    return NextResponse.redirect(
      new URL(withMessage(state.returnTo, "connect_error", "1"), url.origin),
    );
  }

  if (state.scope.kind === "platform" && session.role !== "praxis_admin") {
    await auditFailure(providerSlug, state, "scope_not_allowed");
    return NextResponse.redirect(
      new URL(withMessage(state.returnTo, "connect_error", "1"), url.origin),
    );
  }
  if (
    state.scope.kind === "tenant" &&
    (session.role !== "client_admin" || session.tenantId !== state.scope.tenantId)
  ) {
    await auditFailure(providerSlug, state, "tenant_mismatch");
    return NextResponse.redirect(
      new URL(withMessage(state.returnTo, "connect_error", "1"), url.origin),
    );
  }

  const provider = await getProvider(providerSlug);
  const adapter = adapterFor(providerSlug);
  if (!provider || !adapter?.exchangeCode) {
    await auditFailure(providerSlug, state, "provider_unavailable");
    return NextResponse.redirect(
      new URL(withMessage(state.returnTo, "connect_error", "1"), url.origin),
    );
  }

  try {
    const redirectUri = `${url.origin}${provider.oauth?.callbackPath ?? ""}`;
    const tokens = await adapter.exchangeCode({
      code,
      codeVerifier: state.codeVerifier,
      redirectUri,
    });

    await completeConnection({
      provider: providerSlug,
      scope: state.scope,
      tokens,
      expectedAccount: state.expectedAccount,
      actorId: state.userId,
      actorRole: session.role,
    });

    return NextResponse.redirect(
      new URL(withMessage(state.returnTo, "connected", providerSlug), url.origin),
    );
  } catch (cause) {
    await auditFailure(providerSlug, state, "exchange_failed");
    return NextResponse.redirect(
      new URL(
        withMessage(state.returnTo, "connect_error", providerErrorMessage(cause)),
        url.origin,
      ),
    );
  }
}
