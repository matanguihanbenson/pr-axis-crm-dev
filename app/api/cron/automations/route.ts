import { NextResponse } from "next/server";
import { processDueAutomationRuns } from "@/lib/automations-runner";
import { guardRequest } from "@/lib/http/request-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";
import { recordTimerRun } from "@/lib/db/timer-runs";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * Runs delayed automation steps that are due. Vercel Cron sends GET with
 * Authorization: Bearer $CRON_SECRET; a manual scheduler sends POST with
 * x-health-key. Each run row is claimed once, so overlapping calls cannot send
 * the same step twice.
 */
const refusalLog = refusalHealthLogger({ route: "/api/cron/automations" });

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

  const result = await processDueAutomationRuns(admin);
  if (!result.ran) return NextResponse.json({ ok: false }, { status: 503 });
  await recordTimerRun(admin, "/api/cron/automations", {
    ok: result.ok,
    skipped: result.skipped,
    failed: result.failed,
  });

  return NextResponse.json({
    ok: true,
    okRuns: result.ok,
    skipped: result.skipped,
    failed: result.failed,
  });
}

export async function GET(request: Request) {
  return handleRequest(request);
}

export async function POST(request: Request) {
  return handleRequest(request);
}
