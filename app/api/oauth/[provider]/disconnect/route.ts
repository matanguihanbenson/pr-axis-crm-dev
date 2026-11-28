import { NextResponse } from "next/server";
import type { ConnectionScope } from "@/lib/db/connections";
import { disconnectConnection, providerErrorMessage } from "@/lib/oauth/connect";
import { getOAuthSession } from "@/lib/oauth/request-session";

/** Disconnect revokes at the provider where possible, then deletes the tokens. */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider } = await params;
  const session = await getOAuthSession();

  if (!session) {
    return NextResponse.json({ error: "Sign in and try again." }, { status: 401 });
  }

  let scope: ConnectionScope;
  if (session.role === "praxis_admin") {
    scope = { kind: "platform" };
  } else if (session.role === "client_admin" && session.tenantId) {
    scope = { kind: "tenant", tenantId: session.tenantId };
  } else {
    return NextResponse.json(
      { error: "Only the business owner can disconnect an account." },
      { status: 403 },
    );
  }

  try {
    await disconnectConnection({
      provider,
      scope,
      actorId: session.userId,
      actorRole: session.role,
    });
    return NextResponse.json({ ok: true });
  } catch (cause) {
    return NextResponse.json({ error: providerErrorMessage(cause) }, { status: 502 });
  }
}
