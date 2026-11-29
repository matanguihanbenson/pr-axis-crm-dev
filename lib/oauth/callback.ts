import "server-only";

import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/db/audit";
import { AppError } from "@/lib/errors";
import { logAuditFailure } from "@/lib/errors/log";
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
): Promise<string | null> {
  const tenantId = state?.scope.kind === "tenant" ? state.scope.tenantId : null;

  if (!getAdminSupabase()) {
    await logAuditFailure(
      new AppError("CRM_CONFIG_MISSING"),
      tenantId,
      tenantId ? "settings" : null,
    );
    return "CRM_CONFIG_MISSING";
  }

  const result = await recordAudit({
    tenantId,
    module: tenantId ? "settings" : null,
    actorId: state?.userId ?? "00000000-0000-0000-0000-000000000000",
    actorRole: "system",
    action: "provider_connection_callback_failed",
    targetType: "provider_connection",
    detail: { provider, reason },
  });
  // The callback already returns the provider's failure to the user, so a
  // missing audit row is logged instead of replacing that redirect with a 500.
  if (!result.ok) return result.error.code;
  return null;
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

  const reject = async (reason: string, message = "1"): Promise<NextResponse> => {
    const auditCode = await auditFailure(providerSlug, state, reason);
    const destination = withMessage(state.returnTo, "connect_error", message);
    return NextResponse.redirect(
      new URL(
        state.scope.kind === "platform" && auditCode
          ? withMessage(destination, "audit_error", auditCode)
          : destination,
        url.origin,
      ),
    );
  };

  if (state.provider !== providerSlug) return reject("provider_mismatch");

  const providerError =
    url.searchParams.get("error_description") ?? url.searchParams.get("error");
  const code = url.searchParams.get("code");
  if (providerError || !code) {
    return reject(
      providerError ? "provider_error" : "missing_code",
      providerError ?? "The provider did not return a code. Try again.",
    );
  }

  const session = await getOAuthSession();
  if (!session || session.userId !== state.userId) return reject("session_mismatch");

  if (state.scope.kind === "platform" && session.role !== "praxis_admin") {
    return reject("scope_not_allowed");
  }
  if (
    state.scope.kind === "tenant" &&
    (session.role !== "client_admin" || session.tenantId !== state.scope.tenantId)
  ) {
    return reject("tenant_mismatch");
  }

  const provider = await getProvider(providerSlug);
  const adapter = adapterFor(providerSlug);
  if (!provider || !adapter?.exchangeCode) return reject("provider_unavailable");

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
    return reject("exchange_failed", providerErrorMessage(cause));
  }
}
