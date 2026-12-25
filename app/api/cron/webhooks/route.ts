import { NextResponse } from "next/server";
import { guardRequest } from "@/lib/http/request-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { recordTimerRun } from "@/lib/db/timer-runs";
import { deliverDueWebhooks } from "@/lib/webhooks-delivery";

/**
 * Sends the queued outbound webhooks. Vercel Cron sends GET with
 * Authorization: Bearer $CRON_SECRET; a manual scheduler sends POST with
 * x-health-key. The claim marks each row, so two runs cannot send it twice.
 */
const refusalLog = refusalHealthLogger({ route: "/api/cron/webhooks" });

function requestSecret(request: Request) {
  if (request.headers.has("authorization")) {
    return {
      header: "authorization",
      expected: () => {
        const cronSecret = process.env.CRON_SECRET;
        return Promise.resolve(cronSecret ? `Bearer ${cronSecret}` : null);
      },
    };
  }
  return {
    header: "x-health-key",
    expected: () => Promise.resolve(process.env.HEALTH_ALERT_KEY ?? null),
  };
}

async function handleRequest(request: Request) {
  const guarded = await guardRequest(request, {
    maxBytes: 2 * 1024,
    timeoutMs: 10_000,
    secret: requestSecret(request),
    onRefuse: refusalLog,
  });
  if (!guarded.ok) {
    return NextResponse.json(
      { ok: false, code: guarded.refusal.code, message: guarded.refusal.message },
      { status: guarded.refusal.status },
    );
  }

  const admin = getAdminSupabase();
  if (!admin) return NextResponse.json({ ok: false }, { status: 503 });

  const result = await deliverDueWebhooks(admin, 20);
  await recordTimerRun(admin, "/api/cron/webhooks", result);
  return NextResponse.json({ ok: true, ...result });
}

export async function GET(request: Request) {
  return handleRequest(request);
}

export async function POST(request: Request) {
  return handleRequest(request);
}
