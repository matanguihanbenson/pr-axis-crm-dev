import { NextResponse } from "next/server";
import { guardRequest } from "@/lib/http/request-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";
import { sendHealthDigest } from "@/lib/health/digest";

/**
 * SEC-107. A scheduler calls this with the shared health key. It mails one
 * digest of the open health events, so a policy refusal or a failed send
 * reaches the owner without a page visit. The key is read from the environment
 * at call time and a missing key fails closed.
 */
const refusalLog = refusalHealthLogger({ route: "/api/cron/health-digest" });

export async function POST(request: Request) {
  const guarded = await guardRequest(request, {
    maxBytes: 2 * 1024,
    timeoutMs: 10_000,
    secret: {
      header: "x-health-key",
      expected: () => Promise.resolve(process.env.HEALTH_ALERT_KEY ?? null),
    },
    onRefuse: refusalLog,
  });
  if (!guarded.ok) {
    return NextResponse.json(
      { ok: false, code: guarded.refusal.code, message: guarded.refusal.message },
      { status: guarded.refusal.status },
    );
  }

  const result = await sendHealthDigest();
  if (!result.ok) {
    return NextResponse.json({ ok: false, sent: false }, { status: 503 });
  }

  return NextResponse.json({
    ok: true,
    sent: result.sent,
    count: result.count,
    ...(result.sent ? { occurrences: result.occurrences } : {}),
  });
}
