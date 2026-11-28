import { NextResponse } from "next/server";
import { consumeConnectLink } from "@/lib/oauth/connect-links";
import { adapterFor } from "@/lib/providers/adapters";
import { getProvider, providerIsVisible } from "@/lib/providers/registry";
import {
  appendQuery,
  getOAuthSession,
  safeReturnTo,
} from "@/lib/oauth/request-session";
import { cleanupExpiredStates, createOAuthState } from "@/lib/oauth/state";
import type { ConnectionScope } from "@/lib/db/connections";
import { createRateLimiter } from "@/lib/utils/rate-limit";

/** 20 starts per user per hour (OAuth connect spec section 13). */
const startsPerUser = createRateLimiter(20, 60 * 60 * 1000);

function origin(request: Request): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin).replace(/\/$/, "");
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider: providerSlug } = await params;
  const url = new URL(request.url);
  const linkToken = url.searchParams.get("link");
  const requestedReturnTo = safeReturnTo(
    url.searchParams.get("returnTo"),
    linkToken ? "/settings" : "/settings",
  );

  const session = await getOAuthSession();
  if (!session) {
    const next = encodeURIComponent(`${url.pathname}${url.search}`);
    return NextResponse.redirect(new URL(`/login?next=${next}`, url.origin));
  }

  if (startsPerUser(session.userId)) {
    return NextResponse.json(
      { error: "You have started too many connections. Wait an hour and try again." },
      { status: 429 },
    );
  }

  const provider = await getProvider(providerSlug);
  if (!provider) {
    return NextResponse.redirect(
      new URL(appendQuery(requestedReturnTo, "connect_error", "Unknown provider."), url.origin),
    );
  }

  let scope: ConnectionScope;
  let expectedAccount: string | null = null;
  let returnTo = requestedReturnTo;
  let connectLinkId: string | null = null;

  try {
    if (linkToken) {
      const link = await consumeConnectLink(linkToken, providerSlug);
      if (session.role !== "client_admin" || session.tenantId !== link.tenantId) {
        throw new Error("This link belongs to another account. Sign in to the right account and try again.");
      }
      scope = { kind: "tenant", tenantId: link.tenantId };
      expectedAccount = link.expectedAccount;
      connectLinkId = link.id;
      returnTo = "/settings";
    } else if (url.searchParams.get("scope") === "platform") {
      if (session.role !== "praxis_admin") {
        throw new Error("Only a pr-axis admin can connect a platform account.");
      }
      scope = { kind: "platform" };
      returnTo = safeReturnTo(requestedReturnTo, "/admin/system?tab=settings");
    } else {
      if (session.role !== "client_admin" || !session.tenantId) {
        throw new Error("Only the business owner can connect an account.");
      }
      scope = { kind: "tenant", tenantId: session.tenantId };
    }
  } catch (cause) {
    const message =
      cause instanceof Error ? cause.message : "That connection did not complete. Try again.";
    return NextResponse.redirect(
      new URL(appendQuery(returnTo, "connect_error", message), url.origin),
    );
  }

  if (scope.kind === "tenant" && !providerIsVisible(provider, scope.tenantId)) {
    return NextResponse.redirect(
      new URL(
        appendQuery(
          returnTo,
          "connect_error",
          provider.statusMessage ?? "This integration is not available yet.",
        ),
        url.origin,
      ),
    );
  }

  const adapter = adapterFor(providerSlug);
  if (!adapter) {
    return NextResponse.redirect(
      new URL(
        appendQuery(returnTo, "connect_error", "This integration has no Connect flow."),
        url.origin,
      ),
    );
  }

  await cleanupExpiredStates();

  if (provider.oauth?.embeddedSignup || !adapter.buildAuthUrl) {
    return NextResponse.redirect(
      new URL(appendQuery(returnTo, "whatsapp_connect", "1"), url.origin),
    );
  }

  const { state, challenge } = await createOAuthState({
    userId: session.userId,
    scope,
    provider: providerSlug,
    returnTo,
    connectLinkId,
    expectedAccount,
  });

  const redirectUri = `${origin(request)}${provider.oauth?.callbackPath ?? ""}`;
  const authorizeUrl = await adapter.buildAuthUrl({ state, codeChallenge: challenge, redirectUri });

  return NextResponse.redirect(authorizeUrl);
}
