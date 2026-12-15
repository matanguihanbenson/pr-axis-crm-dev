import { NextResponse } from "next/server";
import {
  failPaymentOrder,
  fulfillPaymentOrder,
  restorePaymentGrace,
  startPaymentGrace,
} from "@/lib/db/payments";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { guardRequest } from "@/lib/http/request-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";
import { getPaymentProvider } from "@/lib/payments/provider";
import { recordSubscriptionHistory } from "@/lib/db/subscription-history";
import { getAdminSupabase } from "@/lib/supabase/admin";

const UNVERIFIED_MESSAGE = "The webhook could not be verified.";
const NOT_SET_UP_MESSAGE = "The payment webhook is not set up yet.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const refusalLog = refusalHealthLogger({
  module: "payments",
  route: "/api/webhooks/polar",
});

function historyBaseKey(
  webhookId: string | null,
  eventType: string,
  parts: Array<string | number | null | undefined>,
): string {
  const id = webhookId?.trim();
  if (id) return `${eventType}:${id}`;
  return [
    eventType,
    ...parts.map((part) => (part === null || part === undefined ? "" : String(part))),
  ].join(":");
}

async function saveHistory(
  admin: NonNullable<ReturnType<typeof getAdminSupabase>>,
  input: Parameters<typeof recordSubscriptionHistory>[1],
): Promise<boolean> {
  const saved = await recordSubscriptionHistory(admin, input);
  if (!saved.ok) {
    await logHealthEvent(admin, saved.error, { module: "payments" });
    return false;
  }
  return saved.data.inserted;
}

async function tenantForOrder(admin: ReturnType<typeof getAdminSupabase>, orderId: string | null) {
  if (!admin || !orderId || !UUID.test(orderId)) return null;
  // Service role lookup that resolves a signed Polar webhook's payment order to its tenant.
  const { data, error } = await admin
    .from("payment_orders")
    .select("tenant_id")
    .eq("id", orderId)
    .maybeSingle<{ tenant_id: string }>();
  if (error || !data) return null;
  return data.tenant_id;
}

/**
 * Polar's signed webhook. The Standard Webhooks headers are verified over the
 * raw body with POLAR_WEBHOOK_SECRET. Only this route marks an order paid;
 * a replay is a no-op and the shared fulfillment function applies the plan or
 * slot exactly once. The raw body and payment details are never logged.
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
      detail: { stage: "polar-webhook", reason: "missing_service_role" },
      module: "payments",
    });
    await logHealthEvent(null, error, { module: "payments" });
    return NextResponse.json(
      { ok: false, code: "CRM_CONFIG_MISSING", message: NOT_SET_UP_MESSAGE },
      { status: 503 },
    );
  }

  const provider = getPaymentProvider("polar");
  const webhookId = request.headers.get("webhook-id")?.trim() || null;
  const verified = provider.verifyWebhook({
    rawBody: guarded.text,
    signature: request.headers.get("webhook-signature"),
    webhookId: request.headers.get("webhook-id"),
    webhookTimestamp: request.headers.get("webhook-timestamp"),
  });
  if (!verified.ok) {
    if (verified.reason === "missing_secret") {
      const error = new AppError("CRM_CONFIG_MISSING", {
        detail: { stage: "polar-webhook", reason: "missing_webhook_secret" },
        module: "payments",
      });
      await logHealthEvent(admin, error, { module: "payments" });
      return NextResponse.json(
        { ok: false, code: "CRM_CONFIG_MISSING", message: NOT_SET_UP_MESSAGE },
        { status: 503 },
      );
    }

    const error = new AppError("CRM_UNAUTHORIZED", {
      detail: { stage: "polar-webhook", reason: verified.reason },
      module: "payments",
      message: "A Polar webhook signature check failed, so the event was refused and nothing changed.",
    });
    await logHealthEvent(admin, error, { module: "payments" });
    return NextResponse.json(
      { ok: false, code: "CRM_UNAUTHORIZED", message: UNVERIFIED_MESSAGE },
      { status: 403 },
    );
  }

  const event = verified.event;
  if (event.type === "ignored") {
    return NextResponse.json(
      { ok: true, ignored: true, eventType: event.eventType },
      { status: 202 },
    );
  }

  if (event.type === "subscription_canceled" || event.type === "subscription_revoked") {
    const tenantId =
      (event.tenantId && UUID.test(event.tenantId) ? event.tenantId : null) ??
      (await tenantForOrder(admin, event.orderId));
    if (!tenantId) {
      return NextResponse.json(
        { ok: true, ignored: true, reason: "tenant_not_found", eventType: event.eventType },
        { status: 202 },
      );
    }
    const kind = event.type === "subscription_canceled" ? "cancellation" : "revocation";
    const historyKey = historyBaseKey(webhookId, event.eventType, [
      event.resourceId,
      event.orderId,
      event.occurredAt,
    ]);
    const inserted = await saveHistory(admin, {
      tenantId,
      kind,
      occurredAt: event.occurredAt,
      eventKey: `${kind}:${historyKey}`,
    });
    return NextResponse.json(
      { ok: true, recorded: inserted, eventType: event.eventType },
      { status: 202 },
    );
  }

  if (event.type === "subscription_failed") {
    const tenantId =
      (event.tenantId && UUID.test(event.tenantId) ? event.tenantId : null) ??
      (await tenantForOrder(admin, event.orderId));
    if (!tenantId) {
      return NextResponse.json(
        { ok: true, ignored: true, reason: "tenant_not_found" },
        { status: 202 },
      );
    }
    const started = await startPaymentGrace(admin, {
      tenantId,
      failedAt: event.failedAt,
    });
    if (!started.ok) {
      const error = new AppError("CRM_PAYMENT_FULFILL_FAILED", {
        detail: {
          stage: "polar-webhook",
          eventType: event.eventType,
          reason: "grace_rpc",
        },
        module: "payments",
      });
      await logHealthEvent(admin, error, { module: "payments" });
      return NextResponse.json(
        { ok: false, code: "CRM_DATA_FAILED", message: "The failed payment event could not be recorded." },
        { status: 500 },
      );
    }
    const historyKey = historyBaseKey(webhookId, event.eventType, [
      event.resourceId,
      event.orderId,
      event.failedAt ?? event.occurredAt,
    ]);
    await saveHistory(admin, {
      tenantId,
      kind: "failed_retry",
      plan: started.data.restorePlan ?? started.data.plan ?? null,
      amountCents: event.amountCents ?? null,
      currency: event.currency ?? null,
      occurredAt: event.failedAt ?? event.occurredAt ?? null,
      eventKey: `failed_retry:${historyKey}`,
    });
    return NextResponse.json({
      ok: true,
      state: started.data.state,
      changed: started.data.changed,
      duplicate: started.data.duplicate,
      plan: started.data.plan,
    });
  }

  if (event.type === "subscription_paid") {
    const tenantId =
      (event.tenantId && UUID.test(event.tenantId) ? event.tenantId : null) ??
      (await tenantForOrder(admin, event.orderId));
    if (!tenantId) {
      return NextResponse.json(
        { ok: true, ignored: true, reason: "tenant_not_found" },
        { status: 202 },
      );
    }
    const restored = await restorePaymentGrace(admin, { tenantId, plan: null });
    if (!restored.ok) {
      const error = new AppError("CRM_PAYMENT_FULFILL_FAILED", {
        detail: {
          stage: "polar-webhook",
          eventType: event.eventType,
          reason: "restore_rpc",
        },
        module: "payments",
      });
      await logHealthEvent(admin, error, { module: "payments" });
      return NextResponse.json(
        { ok: false, code: "CRM_DATA_FAILED", message: "The payment recovery could not be recorded." },
        { status: 500 },
      );
    }
    if (!restored.data.changed) {
      return NextResponse.json(
        { ok: true, ignored: true, eventType: event.eventType },
        { status: 202 },
      );
    }
    if (restored.data.previousState === "grace") {
      const historyKey = historyBaseKey(webhookId, event.eventType, [
        event.resourceId,
        event.orderId,
        event.occurredAt,
      ]);
      await saveHistory(admin, {
        tenantId,
        kind: "grace_recovery",
        plan: restored.data.plan,
        occurredAt: event.occurredAt ?? null,
        eventKey: `grace_recovery:${historyKey}`,
      });
    }
    return NextResponse.json({
      ok: true,
      restored: true,
      state: restored.data.state,
      plan: restored.data.plan,
    });
  }

  if (event.type === "failed") {
    if (!UUID.test(event.orderId)) {
      return NextResponse.json(
        { ok: true, ignored: true, reason: "order_not_found" },
        { status: 202 },
      );
    }
    const failed = await failPaymentOrder(admin, event.orderId);
    if (!failed.ok) {
      const error = new AppError("CRM_PAYMENT_FULFILL_FAILED", {
        detail: {
          stage: "polar-webhook",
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

  if (!UUID.test(event.orderId)) {
    const tenantId = event.tenantId && UUID.test(event.tenantId) ? event.tenantId : null;
    if (tenantId) {
      const restored = await restorePaymentGrace(admin, { tenantId, plan: null });
      if (restored.ok && restored.data.changed) {
        if (restored.data.previousState === "grace") {
          const historyKey = historyBaseKey(webhookId, event.eventType, [
            event.orderId,
            event.paymentId,
            event.amountCents,
          ]);
          await saveHistory(admin, {
            tenantId,
            kind: "grace_recovery",
            plan: restored.data.plan,
            amountCents: event.amountCents,
            currency: event.currency,
            occurredAt: event.occurredAt ?? null,
            eventKey: `grace_recovery:${historyKey}`,
          });
        }
        return NextResponse.json({ ok: true, restored: true, plan: restored.data.plan });
      }
    }
    const error = new AppError("CRM_PAYMENT_FULFILL_FAILED", {
      detail: {
        stage: "polar-webhook",
        eventType: event.eventType,
        reason: "invalid_order_id",
      },
      module: "payments",
    });
    await logHealthEvent(admin, error, { module: "payments" });
    return NextResponse.json(
      { ok: true, ignored: true, reason: "order_not_found" },
      { status: 202 },
    );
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
    if (reason === "not_found") {
      const tenantId =
        (event.tenantId && UUID.test(event.tenantId) ? event.tenantId : null) ??
        (await tenantForOrder(admin, event.orderId));
      if (tenantId) {
        const restored = await restorePaymentGrace(admin, { tenantId, plan: null });
        if (restored.ok && restored.data.changed) {
          if (restored.data.previousState === "grace") {
            const historyKey = historyBaseKey(webhookId, event.eventType, [
              event.orderId,
              event.paymentId,
              event.amountCents,
            ]);
            await saveHistory(admin, {
              tenantId,
              kind: "grace_recovery",
              plan: restored.data.plan,
              amountCents: event.amountCents,
              currency: event.currency,
              occurredAt: event.occurredAt ?? null,
              eventKey: `grace_recovery:${historyKey}`,
            });
          }
          return NextResponse.json({
            ok: true,
            ignored: true,
            restored: true,
            reason: "order_not_found",
            plan: restored.data.plan,
          });
        }
      }
      return NextResponse.json(
        { ok: true, ignored: true, reason: "order_not_found" },
        { status: 202 },
      );
    }
    const error = new AppError("CRM_PAYMENT_FULFILL_FAILED", {
      detail: {
        stage: "polar-webhook",
        eventType: event.eventType,
        orderId: event.orderId,
        reason,
      },
      module: "payments",
    });
    await logHealthEvent(admin, error, { module: "payments" });
    return NextResponse.json(
      {
        ok: false,
        code: "CRM_VALIDATION_FAILED",
        message: "The payment did not match the order.",
      },
      { status: 400 },
    );
  }

  const tenantId =
    (event.tenantId && UUID.test(event.tenantId) ? event.tenantId : null) ??
    (await tenantForOrder(admin, event.orderId));
  if (!fulfilled.data.duplicate && tenantId) {
    const restored = await restorePaymentGrace(admin, {
      tenantId,
      plan: fulfilled.data.kind === "plan_upgrade" ? fulfilled.data.plan : null,
    });
    const paidKey = historyBaseKey(webhookId, event.eventType, [
      event.orderId,
      event.paymentId,
      event.amountCents,
    ]);
    if (restored.ok && restored.data.changed && restored.data.previousState === "grace") {
      await saveHistory(admin, {
        tenantId,
        kind: "grace_recovery",
        plan: restored.data.plan,
        amountCents: event.amountCents,
        currency: event.currency,
        occurredAt: event.occurredAt ?? null,
        eventKey: `grace_recovery:${paidKey}`,
      });
    }
    const recurring =
      Boolean(event.subscriptionId) ||
      event.billing === "month" ||
      fulfilled.data.kind === "plan_upgrade";
    if (recurring) {
      await saveHistory(admin, {
        tenantId,
        kind: "renewal",
        plan: fulfilled.data.plan,
        amountCents: event.amountCents,
        currency: event.currency,
        occurredAt: event.occurredAt ?? null,
        eventKey: `renewal:${paidKey}`,
      });
    }
  }

  return NextResponse.json({
    ok: true,
    duplicate: fulfilled.data.duplicate,
    status: "paid",
    kind: fulfilled.data.kind,
    plan: fulfilled.data.plan,
    moduleCode: fulfilled.data.moduleCode,
    granted: fulfilled.data.granted,
  });
}
