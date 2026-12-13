import { NextResponse } from "next/server";
import type { ConnectionScope } from "@/lib/db/connections";
import { getMetaApp } from "@/lib/oauth/apps";
import { getOAuthSession, safeReturnTo } from "@/lib/oauth/request-session";
import { cleanupExpiredStates, createOAuthState } from "@/lib/oauth/state";
import { guardRequest } from "@/lib/http/request-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";
import { getProvider, providerIsVisible } from "@/lib/providers/registry";

const refusalLog = refusalHealthLogger({ route: "/api/oauth/whatsapp/start" });

/**
 * Embedded Signup cannot use a redirect, so the page asks for a state first and
 * then runs Meta's flow in place. Scope comes from the session.
 */
export async function POST(request: Request) {
  const session = await getOAuthSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in and try again." }, { status: 401 });
  }
  const guarded = await guardRequest(request, {
    maxBytes: 4 * 1024,
    timeoutMs: 10_000,
    onRefuse: refusalLog,
  });
  if (!guarded.ok) {
    return NextResponse.json(
      { error: guarded.refusal.message, code: guarded.refusal.code },
      { status: guarded.refusal.status },
    );
  }

  const body = (guarded.json ?? {}) as { returnTo?: string };
  const returnTo = safeReturnTo(body.returnTo ?? null, "/settings");

  let scope: ConnectionScope;
  if (session.role === "praxis_admin") {
    scope = { kind: "platform" };
  } else if (session.role === "client_admin" && session.tenantId) {
    scope = { kind: "tenant", tenantId: session.tenantId };
  } else {
    return NextResponse.json(
      { error: "Only the business owner can connect an account." },
      { status: 403 },
    );
  }

  const provider = await getProvider("whatsapp");
  if (!provider || !providerIsVisible(provider, session.tenantId)) {
    return NextResponse.json(
      { error: provider?.statusMessage ?? "WhatsApp is not available yet." },
      { status: 409 },
    );
  }

  const app = await getMetaApp();
  if (!app?.loginConfigId) {
    return NextResponse.json(
      {
        error:
          "WhatsApp is not set up yet. Ask pr-axis to add the Meta app and the Embedded Signup configuration in Settings.",
      },
      { status: 409 },
    );
  }

  await cleanupExpiredStates();
  const { state } = await createOAuthState({
    userId: session.userId,
    scope,
    provider: "whatsapp",
    returnTo,
  });

  return NextResponse.json({ state, appId: app.clientId, loginConfigId: app.loginConfigId });
}
