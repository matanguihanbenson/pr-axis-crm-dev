import { NextResponse } from "next/server";
import { guardRequest } from "@/lib/http/request-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";
import { pruneSignInEvents } from "@/lib/db/sign-in-security";
import { pruneActivityLog } from "@/lib/db/activity";
import { captureReportChurnBase } from "@/lib/db/admin-reports";
import { logHealthEvent } from "@/lib/errors/log";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * Daily cron: keeps 90 days of sign-in events and 180 days of business
 * activity, and on the first day of the month in Manila saves the
 * paying-account base for churn. All jobs share this daily slot because the
 * hosting plan allows two cron jobs. Vercel Cron sends GET with
 * Authorization: Bearer $CRON_SECRET; a manual scheduler sends POST with
 * x-health-key.
 */
const refusalLog = refusalHealthLogger({ route: "/api/cron/security-cleanup" });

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

  const pruned = await pruneSignInEvents(admin, 90);
  if (!pruned.ok) {
    await logHealthEvent(admin, pruned.error, { module: "auth" });
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  const activity = await pruneActivityLog(admin, 180);
  let activityDeleted: number | "failed";
  if (!activity.ok) {
    await logHealthEvent(admin, activity.error, { module: "activity" });
    activityDeleted = "failed";
  } else {
    activityDeleted = activity.data;
  }

  const churnBase = await captureReportChurnBase(admin);
  if (!churnBase.ok) {
    await logHealthEvent(admin, churnBase.error, { module: "admin-reports" });
    return NextResponse.json(
      { ok: false, deleted: pruned.data, activity_deleted: activityDeleted, churn_base: "failed" },
      { status: 503 },
    );
  }

  if (activityDeleted === "failed") {
    return NextResponse.json(
      { ok: false, deleted: pruned.data, activity_deleted: activityDeleted, churn_base: churnBase.data },
      { status: 503 },
    );
  }

  return NextResponse.json({
    ok: true,
    deleted: pruned.data,
    activity_deleted: activityDeleted,
    churn_base: churnBase.data,
  });
}

export async function GET(request: Request) {
  return handleRequest(request);
}

export async function POST(request: Request) {
  return handleRequest(request);
}
