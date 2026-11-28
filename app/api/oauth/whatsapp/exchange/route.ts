import { NextResponse } from "next/server";
import { z } from "zod";
import { completeConnection, providerErrorMessage } from "@/lib/oauth/connect";
import { getOAuthSession } from "@/lib/oauth/request-session";
import { consumeOAuthState } from "@/lib/oauth/state";
import { adapterFor } from "@/lib/providers/adapters";
import { getProvider, providerIsVisible } from "@/lib/providers/registry";
import { createRateLimiter } from "@/lib/utils/rate-limit";

const exchangesPerIp = createRateLimiter(10, 60 * 1000);

const bodySchema = z.object({
  state: z.string().min(10),
  code: z.string().min(1).max(2048),
  phoneNumberId: z.string().max(64).default(""),
  wabaId: z.string().max(64).default(""),
});

/**
 * WhatsApp Embedded Signup returns through Meta's session events, not a
 * redirect, so the exchange is a POST. The state is consumed server-side
 * exactly as on a redirect callback.
 */
export async function POST(request: Request) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "local";
  if (exchangesPerIp(ip)) {
    return NextResponse.json({ error: "Too many attempts. Wait a minute." }, { status: 429 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "That connection did not complete. Try again." }, { status: 400 });
  }

  let state;
  try {
    state = await consumeOAuthState(parsed.data.state);
  } catch {
    return NextResponse.json({ error: "That connection did not complete. Try again." }, { status: 400 });
  }

  const session = await getOAuthSession();
  if (
    !session ||
    session.userId !== state.userId ||
    state.provider !== "whatsapp" ||
    (state.scope.kind === "tenant" &&
      (session.role !== "client_admin" || session.tenantId !== state.scope.tenantId)) ||
    (state.scope.kind === "platform" && session.role !== "praxis_admin")
  ) {
    return NextResponse.json({ error: "That connection did not complete. Try again." }, { status: 403 });
  }

  const provider = await getProvider("whatsapp");
  if (!provider || (state.scope.kind === "tenant" && !providerIsVisible(provider, state.scope.tenantId))) {
    return NextResponse.json(
      { error: provider?.statusMessage ?? "WhatsApp is not available yet." },
      { status: 409 },
    );
  }

  const adapter = adapterFor("whatsapp");
  if (!adapter?.exchangeEmbeddedSignup) {
    return NextResponse.json({ error: "WhatsApp has no exchange adapter." }, { status: 409 });
  }

  try {
    const tokens = await adapter.exchangeEmbeddedSignup({
      code: parsed.data.code,
      phoneNumberId: parsed.data.phoneNumberId,
      wabaId: parsed.data.wabaId,
      redirectUri: "",
    });

    const result = await completeConnection({
      provider: "whatsapp",
      scope: state.scope,
      tokens,
      expectedAccount: state.expectedAccount,
      actorId: state.userId,
      actorRole: session.role,
    });

    return NextResponse.json({ ok: true, account: result.accountLabel });
  } catch (cause) {
    return NextResponse.json({ error: providerErrorMessage(cause) }, { status: 502 });
  }
}
