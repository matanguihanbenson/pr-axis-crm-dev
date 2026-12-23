import { NextResponse } from "next/server";
import { processQueuedInvoiceReminders } from "@/lib/invoice-reminder-send";
import { sendWeeklyRecaps } from "@/lib/weekly-recap-send";
import { guardRequest } from "@/lib/http/request-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";
import { platformFromAddress } from "@/lib/mail/test-message";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * The scheduler calls this after the database job queues due automatic
 * reminders. Vercel Cron sends GET with Authorization: Bearer $CRON_SECRET;
 * a manual scheduler sends POST with x-health-key. The queue row is the
 * idempotency guard; this route only delivers rows that are still queued.
 */
const refusalLog = refusalHealthLogger({ route: "/api/cron/invoice-reminders" });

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
  const from = platformFromAddress();
  if (!admin || !from) {
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  const result = await processQueuedInvoiceReminders(admin, { from });

  // The Monday recap rides this daily run: it checks each business time zone
  // and sends only on a Monday at 8 or later, once per week. A recap refusal
  // never fails the reminder run and never marks the week as sent.
  const recap = await sendWeeklyRecaps(admin, { from });

  // The repeat generator is idempotent per period, so this daily call only
  // covers a day the hourly database job missed; it never doubles a copy.
  const repeats = await admin.rpc("generate_due_customer_invoice_repeats", {});

  // The expense repeat keeps one row per month in expense_repeat_runs, so a
  // second run of this job on the same day copies nothing.
  const expenseRepeats = await admin.rpc("generate_due_expense_repeats", {});

  if (!result.ok) {
    return NextResponse.json({ ok: false, recap }, { status: 503 });
  }

  return NextResponse.json({
    ok: true,
    sent: result.sent,
    skipped: result.skipped,
    failed: result.failed,
    recap: { sent: recap.sent, skipped: recap.skipped, refused: recap.refused },
    repeats: { created: typeof repeats.data === "number" ? repeats.data : 0, ok: !repeats.error },
    expenseRepeats: {
      created: typeof expenseRepeats.data === "number" ? expenseRepeats.data : 0,
      ok: !expenseRepeats.error,
    },
  });
}

export async function GET(request: Request) {
  return handleRequest(request);
}

export async function POST(request: Request) {
  return handleRequest(request);
}
