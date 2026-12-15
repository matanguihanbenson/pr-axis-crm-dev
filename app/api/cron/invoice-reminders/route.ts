import { NextResponse } from "next/server";
import { processQueuedInvoiceReminders } from "@/lib/invoice-reminder-send";
import { guardRequest } from "@/lib/http/request-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";
import { platformFromAddress } from "@/lib/mail/test-message";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * A scheduler calls this with the shared health key after the database job
 * queues due automatic reminders. The queue row is the idempotency guard; this
 * route only delivers rows that are still queued.
 */
const refusalLog = refusalHealthLogger({ route: "/api/cron/invoice-reminders" });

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

  const admin = getAdminSupabase();
  const from = platformFromAddress();
  if (!admin || !from) {
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  const result = await processQueuedInvoiceReminders(admin, { from });
  if (!result.ok) {
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  return NextResponse.json({
    ok: true,
    sent: result.sent,
    skipped: result.skipped,
    failed: result.failed,
  });
}
