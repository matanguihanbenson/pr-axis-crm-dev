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
import { resolvePolarProduct } from "@/lib/payments/polar";
import { sendPaymentReceipt } from "@/lib/payments/receipt";
import type { ModuleBilling, PaymentKind } from "@/lib/payments/types";
import { applyCancellation, saveTenantPolarIds } from "@/lib/db/billing-subscription";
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

type PolarOrderRow = {
  id: string;
  tenantId: string;
  amountCents: number;
  currency: string;
  status: string;
};

function parsePolarOrderRow(raw: unknown): PolarOrderRow | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const id = typeof row.id === "string" ? row.id : "";
  const tenantId = typeof row.tenant_id === "string" ? row.tenant_id : "";
  if (!id || !tenantId) return null;
  return {
    id,
    tenantId,
    amountCents: Number(row.amount_cents ?? 0),
    currency: String(row.currency ?? "").toUpperCase(),
    status: String(row.status ?? "pending"),
  };
}

/**
 * Resolve a signed Polar paid order to its payment order row. The metadata
 * order id is tried first, then the Polar checkout id, then the Polar order id.
 */
async function findPolarOrder(
  admin: NonNullable<ReturnType<typeof getAdminSupabase>>,
  event: { orderId: string; checkoutId: string | null; paymentId: string | null },
): Promise<{ order: PolarOrderRow; matchedBy: string } | null> {
  const columns = "id, tenant_id, amount_cents, currency, status";
  if (UUID.test(event.orderId)) {
    // Service role lookup of a signed Polar webhook's payment order by metadata order id.
    const { data, error } = await admin
      .from("payment_orders")
      .select(columns)
      .eq("id", event.orderId)
      .maybeSingle();
    const order = !error ? parsePolarOrderRow(data) : null;
    if (order) return { order, matchedBy: "order_id" };
  }
  if (event.checkoutId) {
    // Service role lookup of a signed Polar webhook's payment order by Polar checkout id.
    const { data, error } = await admin
      .from("payment_orders")
      .select(columns)
      .eq("provider", "polar")
      .eq("provider_checkout_id", event.checkoutId)
      .maybeSingle();
    const order = !error ? parsePolarOrderRow(data) : null;
    if (order) return { order, matchedBy: "checkout_id" };
  }
  if (event.paymentId) {
    // Service role lookup of a signed Polar webhook's payment order by Polar order id.
    const { data, error } = await admin
      .from("payment_orders")
      .select(columns)
      .eq("provider", "polar")
      .eq("provider_payment_id", event.paymentId)
      .maybeSingle();
    const order = !error ? parsePolarOrderRow(data) : null;
    if (order) return { order, matchedBy: "payment_id" };
  }
  return null;
}

/**
 * Last-resort recovery for a signed paid Polar order whose local order row is
 * missing. The product id maps back to the plan or slot, and the tenant comes
 * from the signed metadata or Polar customer external id.
 */
async function createOrderFromPolarEvent(
  admin: NonNullable<ReturnType<typeof getAdminSupabase>>,
  event: {
    tenantId?: string | null;
    checkoutId: string | null;
    paymentId: string | null;
    amountCents: number;
    currency: string;
    productId?: string | null;
    customerEmail?: string | null;
    metadataKind?: string | null;
    plan?: string | null;
    moduleCode?: string | null;
    billing?: string | null;
  },
): Promise<{ order: PolarOrderRow; matchedBy: string } | null> {
  const tenantId = event.tenantId && UUID.test(event.tenantId) ? event.tenantId : null;
  if (!tenantId) return null;
  const mapping = await resolvePolarProduct(event.productId ?? null);
  let kind: PaymentKind | null = null;
  let plan: string | null = null;
  let moduleCode: string | null = null;
  let billing: ModuleBilling | null = null;

  if (event.metadataKind === "slot" || mapping?.kind === "slot") {
    kind = "slot";
  } else if (event.metadataKind === "module_purchase" && event.moduleCode) {
    kind = "module_purchase";
    moduleCode = event.moduleCode;
    billing = event.billing === "month" ? "month" : "once";
  } else if (mapping?.kind === "plan_upgrade") {
    kind = "plan_upgrade";
    plan = mapping.plan;
  } else if (event.metadataKind === "plan_upgrade") {
    kind = "plan_upgrade";
    plan = event.plan === "crm_system" || event.plan === "full_automate" ? event.plan : null;
  }
  if (!kind) return null;
  if (kind === "plan_upgrade" && !plan) return null;

  // Service role read of the tenant owner so a recovered paid order has a user_id for fulfillment.
  const { data: owner, error: ownerError } = await admin
    .from("tenant_members")
    .select("user_id")
    .eq("tenant_id", tenantId)
    .eq("role", "client_admin")
    .limit(1)
    .maybeSingle<{ user_id: string }>();
  if (ownerError || !owner?.user_id) return null;

  const { data: inserted, error: insertError } = await admin
    .from("payment_orders")
    .insert({
      tenant_id: tenantId,
      user_id: owner.user_id,
      provider: "polar",
      kind,
      plan,
      module_code: moduleCode,
      billing,
      amount_cents: event.amountCents,
      currency: event.currency,
      status: "pending",
      provider_checkout_id: event.checkoutId,
      provider_payment_id: event.paymentId,
      customer_email: event.customerEmail ?? null,
    })
    .select("id, tenant_id, amount_cents, currency, status")
    .maybeSingle();
  if (insertError) return null;
  const order = parsePolarOrderRow(inserted);
  if (!order) return null;
  return { order, matchedBy: "product_mapping" };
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
    // A cancelled or revoked subscription must not keep a paid plan. The same
    // settlement path as the Cancel button schedules Starter on the live end.
    const settled = await applyCancellation(admin, {
      tenantId,
      subscriptionId: event.resourceId,
      customerId: event.customerId ?? null,
      periodEnd: event.currentPeriodEnd ?? null,
    });
    if (!settled.ok) {
      await logHealthEvent(admin, settled.error, { tenantId, module: "payments" });
      return NextResponse.json(
        { ok: false, code: "CRM_DATA_FAILED", message: "The cancelled subscription could not be recorded." },
        { status: 500 },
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
    await saveTenantPolarIds(admin, tenantId, {
      subscriptionId: event.resourceId,
      customerId: event.customerId ?? null,
    });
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
    await saveTenantPolarIds(admin, tenantId, {
      subscriptionId: event.resourceId,
      customerId: event.customerId ?? null,
      periodEnd: event.currentPeriodEnd ?? null,
    });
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

  const matched = await findPolarOrder(admin, event);
  let order = matched?.order ?? null;
  let matchedBy = matched?.matchedBy ?? null;
  if (!order) {
    const recovered = await createOrderFromPolarEvent(admin, event);
    if (recovered) {
      order = recovered.order;
      matchedBy = recovered.matchedBy;
    }
  }
  const tenantId =
    (event.tenantId && UUID.test(event.tenantId) ? event.tenantId : null) ??
    order?.tenantId ??
    null;

  const logPaidFailure = async (reason: string) => {
    const error = new AppError("CRM_PAYMENT_FULFILL_FAILED", {
      detail: {
        stage: "polar-webhook",
        provider: "polar",
        eventType: event.eventType,
        reason,
        orderId: order?.id ?? (event.orderId || null),
        matchedBy,
        metadataOrderId: event.orderId || null,
        checkoutId: event.checkoutId,
        paymentId: event.paymentId,
        productId: event.productId ?? null,
        tenantId,
        paidAmount: event.amountCents,
        paidCurrency: event.currency,
        eventAmountCandidates: event.amountCandidates ?? [event.amountCents],
        orderAmount: order?.amountCents ?? null,
        orderCurrency: order?.currency ?? null,
        orderStatus: order?.status ?? null,
      },
      module: "payments",
      message:
        reason === "amount_mismatch"
          ? "A signed Polar order.paid amount or currency did not match its payment order, so the order was not marked paid and no plan or slot changed. Check the Polar subtotal/total amount and the saved order amount."
          : `A signed Polar webhook could not be fulfilled (${reason}), so the order was not marked paid and no plan or slot changed.`,
    });
    await logHealthEvent(admin, error, { module: "payments" });
  };

  const restoreGraceForPaid = async (plan: string | null) => {
    if (!tenantId) return null;
    const restored = await restorePaymentGrace(admin, { tenantId, plan });
    if (!restored.ok) return null;
    if (restored.data.changed && restored.data.previousState === "grace") {
      const historyKey = historyBaseKey(webhookId, event.eventType, [
        order?.id ?? event.orderId,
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
    return restored.data;
  };

  if (!order) {
    await logPaidFailure("order_not_found");
    const restored = await restoreGraceForPaid(null);
    if (restored?.changed) {
      return NextResponse.json({
        ok: true,
        ignored: true,
        restored: true,
        reason: "order_not_found",
        plan: restored.plan,
      });
    }
    return NextResponse.json(
      { ok: true, ignored: true, reason: "order_not_found" },
      { status: 202 },
    );
  }

  const candidates = event.amountCandidates ?? [event.amountCents];
  const paidAmount =
    candidates.includes(order.amountCents) && order.currency === event.currency
      ? order.amountCents
      : event.amountCents;

  const fulfilled = await fulfillPaymentOrder(admin, {
    orderId: order.id,
    amountCents: paidAmount,
    currency: event.currency,
    checkoutId: event.checkoutId,
    paymentId: event.paymentId,
    customerEmail: event.customerEmail ?? null,
  });
  if (!fulfilled.ok) {
    const reason = String(fulfilled.error.detail.reason ?? "refused");
    if (reason === "not_found") {
      await logPaidFailure("order_not_found");
      const restored = await restoreGraceForPaid(null);
      if (restored?.changed) {
        return NextResponse.json({
          ok: true,
          ignored: true,
          restored: true,
          reason: "order_not_found",
          plan: restored.plan,
        });
      }
      return NextResponse.json(
        { ok: true, ignored: true, reason: "order_not_found" },
        { status: 202 },
      );
    }
    await logPaidFailure(reason);
    return NextResponse.json(
      {
        ok: false,
        code: "CRM_VALIDATION_FAILED",
        message:
          reason === "amount_mismatch"
            ? "The paid amount or currency did not match the order."
            : "The payment did not match the order.",
      },
      { status: 400 },
    );
  }

  if (!fulfilled.data.duplicate && tenantId) {
    await saveTenantPolarIds(admin, tenantId, {
      subscriptionId: event.subscriptionId,
      customerId: event.customerId ?? null,
      periodEnd: event.currentPeriodEnd ?? null,
    });
    await restoreGraceForPaid(
      fulfilled.data.kind === "plan_upgrade" ? fulfilled.data.plan : null,
    );
    const paidKey = historyBaseKey(webhookId, event.eventType, [
      order.id,
      event.paymentId,
      paidAmount,
    ]);
    const recurring =
      Boolean(event.subscriptionId) ||
      event.billing === "month" ||
      fulfilled.data.kind === "plan_upgrade";
    if (recurring) {
      await saveHistory(admin, {
        tenantId,
        kind: "renewal",
        plan: fulfilled.data.plan,
        amountCents: paidAmount,
        currency: event.currency,
        occurredAt: event.occurredAt ?? null,
        eventKey: `renewal:${paidKey}`,
      });
    }
    if (event.customerEmail) {
      await sendPaymentReceipt(admin, {
        tenantId,
        orderId: order.id,
        email: event.customerEmail,
        kind: fulfilled.data.kind as PaymentKind,
        plan: fulfilled.data.plan,
        moduleCode: fulfilled.data.moduleCode,
        amountCents: paidAmount,
        currency: event.currency,
        paidAt: new Date().toISOString(),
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
    matchedBy,
  });
}
