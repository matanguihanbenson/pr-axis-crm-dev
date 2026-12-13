import { NextResponse } from "next/server";
import { z } from "zod";
import { PLATFORM_PROVIDERS, type ConnectionScope } from "@/lib/db/connections";
import { AppError } from "@/lib/errors";
import { guardRequest } from "@/lib/http/request-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";
import { completeConnection, providerErrorMessage } from "@/lib/oauth/connect";
import { getOAuthSession } from "@/lib/oauth/request-session";
import { adapterFor } from "@/lib/providers/adapters";
import { getProvider, providerIsVisible } from "@/lib/providers/registry";

const refusalLog = refusalHealthLogger({ route: "/api/oauth/[provider]/manual" });

const bodySchema = z.object({
  fields: z.record(z.string(), z.string().max(4096)),
});

/**
 * The manual fallback. The scope is decided from the session, never from the
 * request, and the credential is tested with a real read call before it is
 * stored.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider: providerSlug } = await params;

  const session = await getOAuthSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in and try again." }, { status: 401 });
  }

  const guarded = await guardRequest(request, {
    maxBytes: 16 * 1024,
    timeoutMs: 10_000,
    onRefuse: refusalLog,
  });
  if (!guarded.ok) {
    return NextResponse.json(
      { error: guarded.refusal.message, code: guarded.refusal.code },
      { status: guarded.refusal.status },
    );
  }

  const parsed = bodySchema.safeParse(guarded.json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Check the fields and try again." }, { status: 400 });
  }

  const provider = await getProvider(providerSlug);
  if (!provider) {
    return NextResponse.json({ error: "Unknown integration." }, { status: 404 });
  }

  let scope: ConnectionScope;
  if (session.role === "praxis_admin") {
    if (!(PLATFORM_PROVIDERS as readonly string[]).includes(providerSlug)) {
      return NextResponse.json(
        { error: "This integration has no platform scope." },
        { status: 409 },
      );
    }
    scope = { kind: "platform" };
  } else if (session.role === "client_admin" && session.tenantId) {
    scope = { kind: "tenant", tenantId: session.tenantId };
  } else {
    return NextResponse.json(
      { error: "Only the business owner can connect an account." },
      { status: 403 },
    );
  }

  if (scope.kind === "tenant" && !providerIsVisible(provider, scope.tenantId)) {
    return NextResponse.json(
      { error: provider.statusMessage ?? "This integration is not available yet." },
      { status: 409 },
    );
  }

  const adapter = adapterFor(providerSlug);
  if (!adapter?.manualToTokens) {
    return NextResponse.json(
      { error: "This integration has no manual option." },
      { status: 409 },
    );
  }

  try {
    adapter.validateManual?.(parsed.data.fields);
    const tokens = await adapter.manualToTokens(parsed.data.fields);

    // The credential must prove itself with a read call before it is stored.
    await adapter.test(tokens);

    const result = await completeConnection({
      provider: providerSlug,
      scope,
      tokens,
      actorId: session.userId,
      actorRole: session.role,
    });

    return NextResponse.json({ ok: true, account: result.accountLabel });
  } catch (cause) {
    const message = providerErrorMessage(cause);
    return NextResponse.json(
      { error: message },
      { status: cause instanceof AppError && cause.code === "CRM_VALIDATION_FAILED" ? 400 : 502 },
    );
  }
}
