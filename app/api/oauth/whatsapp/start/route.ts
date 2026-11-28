import { NextResponse } from "next/server";
import type { ConnectionScope } from "@/lib/db/connections";
import { getMetaApp } from "@/lib/oauth/apps";
import { getOAuthSession, safeReturnTo } from "@/lib/oauth/request-session";
import { cleanupExpiredStates, createOAuthState } from "@/lib/oauth/state";
import { getProvider, providerIsVisible } from "@/lib/providers/registry";
import { createRateLimiter } from "@/lib/utils/rate-limit";

const startsPerUser = createRateLimiter(20, 60 * 60 * 1000);

/**
 * Embedded Signup cannot use a redirect, so the page asks for a state first and
 * then runs Meta's flow in place. Scope comes from the session.
 */
export async function POST(request: Request) {
  const session = await getOAuthSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in and try again." }, { status: 401 });
  }
  if (startsPerUser(session.userId)) {
    return NextResponse.json(
      { error: "You have started too many connections. Wait an hour and try again." },
      { status: 429 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as { returnTo?: string };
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
