import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/auth/session";
import { testPlatformResendKey } from "@/lib/email/resend";
import { guardRequest } from "@/lib/http/request-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";

const bodySchema = z.object({ key: z.string().max(1000) });

const refusalLog = refusalHealthLogger({ route: "/api/admin/resend/test" });

/**
 * Sends exactly one email, to the signed-in admin, so the key is proven end to
 * end. It never writes a setting and never mails a client.
 */
export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session.ok) {
    return NextResponse.json(
      { ok: false, code: session.error.code, message: session.error.message },
      { status: 401 },
    );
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

  const parsed = bodySchema.safeParse(guarded.json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "CRM_VALIDATION_FAILED",
        message: "The test request did not match the contract.",
      },
      { status: 400 },
    );
  }

  const key = parsed.data.key.trim();
  if (!key) {
    return NextResponse.json({
      ok: false,
      message: "Resend rejected the key. Check it and try again.",
    });
  }

  const result = await testPlatformResendKey(key, session.data.email);

  const message = result.ok
    ? `Test email sent to ${session.data.email}.`
    : result.status === 401 || result.status === 403
      ? "Resend rejected the key. Check it and try again."
      : "Could not reach Resend. Check the key and try again.";

  return NextResponse.json({ ok: result.ok, message });
}
