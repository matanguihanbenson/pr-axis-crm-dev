import { NextResponse } from "next/server";
import { failPaymentOrder, fulfillPaymentOrder } from "@/lib/db/payments";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { guardRequest } from "@/lib/http/request-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";
import { getPaymentProvider } from "@/lib/payments/provider";
import { getAdminSupabase } from "@/lib/supabase/admin";

const UNVERIFIED_MESSAGE = "The webhook could not be verified.";
const NOT_SET_UP_MESSAGE = "The payment webhook is not set up yet.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const refusalLog = refusalHealthLogger({
  module: "payments",
  route: "/api/webhooks/paymongo",
});

/**
 * PayMongo's signed webhook. A good signature is checked over the raw body
 * with PAYMONGO_WEBHOOK_SECRET. Only this route marks an order paid; a replay
 * is a no-op and a failed or expired event changes nothing but the status.
 * The raw body and any payment details are never logged.
 */
export async function POST(request: Request) {
  const guarded = await guardRequest(request, {
    maxBytes: 64 * 1024,
    timeoutMs: 10_000,
    onRefuse: refusalLog,
  });
  if (!guarded.ok) {
    return NextResponse.json(
      { ok: false, code: guarded.refusal.code, message: guarded.refusal.message },
      { status: guarded.refusal.status },
    );
  }

  const admin = getAdminSupabase();
  if (!admin) {
    const error = new AppError("CRM_CONFIG_MISSING", {
      detail: { stage: "paymongo-webhook", reason: "missing_service_role" },
      module: "payments",
    });
    await logHealthEvent(null, error, { module: "payments" });
    return NextResponse.json(
      { ok: false, code: "CRM_CONFIG_MISSING", message: NOT_SET_UP_MESSAGE },
      { status: 503 },
    );
  }

  const provider = getPaymentProvider("paymongo");
  const verified = provider.verifyWebhook({
    rawBody: guarded.text,
    signature: request.headers.get("paymongo-signature"),
  });
  if (!verified.ok) {
    if (verified.reason === "missing_secret") {
      const error = new AppError("CRM_CONFIG_MISSING", {
        detail: { stage: "paymongo-webhook", reason: "missing_webhook_secret" },
        module: "payments",
      });
      await logHealthEvent(admin, error, { module: "payments" });
      return NextResponse.json(
        { ok: false, code: "CRM_CONFIG_MISSING", message: NOT_SET_UP_MESSAGE },
        { status: 503 },
      );
    }

    const error = new AppError("CRM_UNAUTHORIZED", {
      detail: { stage: "paymongo-webhook", reason: verified.reason },
      module: "payments",
      message: "A PayMongo webhook signature check failed, so the event was refused and nothing changed.",
    });
    await logHealthEvent(admin, error, { module: "payments" });
    return NextResponse.json(
      { ok: false, code: "CRM_UNAUTHORIZED", message: UNVERIFIED_MESSAGE },
      { status: 401 },
    );
  }

  const event = verified.event;
  if (event.type === "ignored") {
    return NextResponse.json({ ok: true, ignored: true, eventType: event.eventType });
  }
  if (event.type !== "paid" && event.type !== "failed") {
    return NextResponse.json({ ok: true, ignored: true, eventType: event.eventType });
  }

  if (!UUID.test(event.orderId)) {
    const error = new AppError("CRM_PAYMENT_FULFILL_FAILED", {
      detail: {
        stage: "paymongo-webhook",
        eventType: event.eventType,
        reason: "invalid_order_id",
      },
      module: "payments",
    });
    await logHealthEvent(admin, error, { module: "payments" });
    return NextResponse.json({ ok: true, ignored: true, reason: "order_not_found" });
  }

  if (event.type === "failed") {
    const failed = await failPaymentOrder(admin, event.orderId);
    if (!failed.ok) {
      const error = new AppError("CRM_PAYMENT_FULFILL_FAILED", {
        detail: {
          stage: "paymongo-webhook",
          eventType: event.eventType,
          orderId: event.orderId,
          reason: "fail_rpc",
        },
        module: "payments",
      });
      await logHealthEvent(admin, error, { module: "payments" });
      return NextResponse.json(
        { ok: false, code: "CRM_DATA_FAILED", message: "The payment event could not be recorded." },
        { status: 500 },
      );
    }
    return NextResponse.json({
      ok: true,
      status: failed.data.status,
      changed: failed.data.changed,
    });
  }

  const fulfilled = await fulfillPaymentOrder(admin, {
    orderId: event.orderId,
    amountCents: event.amountCents,
    currency: event.currency,
    checkoutId: event.checkoutId,
    paymentId: event.paymentId,
  });
  if (!fulfilled.ok) {
    const reason = String(fulfilled.error.detail.reason ?? "refused");
    const error = new AppError("CRM_PAYMENT_FULFILL_FAILED", {
      detail: {
        stage: "paymongo-webhook",
        eventType: event.eventType,
        orderId: event.orderId,
        reason,
      },
      module: "payments",
    });
    await logHealthEvent(admin, error, { module: "payments" });
    if (reason === "not_found") {
      return NextResponse.json({ ok: true, ignored: true, reason: "order_not_found" });
    }
    return NextResponse.json(
      {
        ok: false,
        code: "CRM_VALIDATION_FAILED",
        message: "The payment did not match the order.",
      },
      { status: 400 },
    );
  }

  return NextResponse.json({
    ok: true,
    duplicate: fulfilled.data.duplicate,
    status: "paid",
    kind: fulfilled.data.kind,
    plan: fulfilled.data.plan,
  });
}
