import { NextResponse } from "next/server";
import { requireAdminContext } from "@/lib/auth/admin-context";
import { AppError } from "@/lib/errors";
import { guardRequest } from "@/lib/http/request-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";
import { getGoogleApp, getMetaApp } from "@/lib/oauth/apps";

const refusalLog = refusalHealthLogger({ route: "/api/admin/provider-apps/test" });

/**
 * Prove the app credentials are accepted by the provider without exchanging a
 * real grant and without writing anything.
 */
export async function POST(request: Request) {
  let context;
  try {
    context = await requireAdminContext();
  } catch {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const guarded = await guardRequest(request, {
    maxBytes: 8 * 1024,
    timeoutMs: 10_000,
    onRefuse: refusalLog,
  });
  if (!guarded.ok) {
    return NextResponse.json(
      { ok: false, code: guarded.refusal.code, message: guarded.refusal.message },
      { status: guarded.refusal.status },
    );
  }

  const body = (guarded.json ?? {}) as { family?: string };

  try {
    if (body.family === "google") {
      const app = await getGoogleApp();
      if (!app) {
        return NextResponse.json({
          ok: false,
          error: "Add the Google client id and secret first.",
        });
      }

      // A deliberately invalid code: Google answers invalid_grant when the
      // client credentials are accepted, and invalid_client when they are not.
      const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: app.clientId,
          client_secret: app.clientSecret,
          code: "pr-axis-connection-test",
          grant_type: "authorization_code",
          redirect_uri: "http://localhost",
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (payload.error === "invalid_client" || response.status === 401) {
        return NextResponse.json({
          ok: false,
          error: "Google rejected the client id or secret. Check both values.",
        });
      }
      return NextResponse.json({ ok: true });
    }

    if (body.family === "meta") {
      const app = await getMetaApp();
      if (!app) {
        return NextResponse.json({ ok: false, error: "Add the Meta app id and secret first." });
      }
      const url = new URL("https://graph.facebook.com/v21.0/oauth/access_token");
      url.searchParams.set("client_id", app.clientId);
      url.searchParams.set("client_secret", app.clientSecret);
      url.searchParams.set("grant_type", "client_credentials");
      const response = await fetch(url);
      if (!response.ok) {
        return NextResponse.json({
          ok: false,
          error: "Meta rejected the app id or secret. Check both values.",
        });
      }
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: "Unknown provider family." }, { status: 400 });
  } catch (cause) {
    return NextResponse.json({
      ok: false,
      error: cause instanceof AppError ? cause.message : "The test could not run.",
    });
  }
}
