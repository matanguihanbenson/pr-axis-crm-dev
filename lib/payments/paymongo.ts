import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import type { PaymentWebhookEvent } from "./types";
import type {
  CreateCheckoutInput,
  CreateCheckoutResult,
  PaymentProvider,
  WebhookVerificationResult,
} from "./provider";

const PAYMONGO_API = "https://api.paymongo.com";
const ENV_KEYS = ["PAYMONGO_SECRET_KEY", "PAYMONGO_PUBLIC_KEY", "PAYMONGO_WEBHOOK_SECRET"] as const;

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function positiveInteger(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function orderIdFrom(attrs: Record<string, unknown>): string | null {
  const metadata = record(attrs.metadata);
  return (
    text(attrs.reference_number) ??
    text(metadata.order_id) ??
    text(attrs.external_reference_number)
  );
}

function eventParts(json: unknown): {
  eventType: string;
  resource: Record<string, unknown>;
} {
  const root = record(json);
  const data = record(root.data);
  if (data.type === "event") {
    const attrs = record(data.attributes);
    return { eventType: text(attrs.type) ?? "", resource: record(attrs.data) };
  }
  if (typeof data.type === "string" && data.type.includes(".")) {
    return { eventType: data.type, resource: record(data.data) };
  }
  const attrs = record(root.attributes);
  return {
    eventType: text(attrs.type) ?? text(root.type) ?? "",
    resource: record(attrs.data ?? data),
  };
}

function parseEvent(json: unknown): PaymentWebhookEvent {
  const { eventType, resource } = eventParts(json);
  if (!eventType) return { type: "ignored", eventType: "" };
  const attrs = record(resource.attributes);

  if (eventType === "checkout_session.payment.paid" || eventType === "payment.paid") {
    const orderId = orderIdFrom(attrs);
    if (!orderId) return { type: "ignored", eventType };
    const payments = Array.isArray(attrs.payments) ? attrs.payments.map(record) : [];
    const paidPayment =
      payments.find((payment) => text(record(payment.attributes).status) === "paid") ?? payments[0];
    const paidAttrs = record(paidPayment?.attributes);
    const intentAttrs = record(record(attrs.payment_intent).attributes);
    const amountCents =
      positiveInteger(paidAttrs.amount) ??
      positiveInteger(intentAttrs.amount) ??
      positiveInteger(attrs.amount_paid) ??
      positiveInteger(attrs.amount);
    const currency =
      text(paidAttrs.currency) ?? text(intentAttrs.currency) ?? text(attrs.currency);
    if (amountCents === null || !currency) return { type: "ignored", eventType };
    const checkoutId =
      resource.type === "checkout_session"
        ? text(resource.id)
        : text(attrs.checkout_session_id);
    return {
      type: "paid",
      eventType,
      orderId,
      checkoutId,
      paymentId: paidPayment ? text(paidPayment.id) : text(attrs.payment_id),
      amountCents,
      currency: currency.toUpperCase(),
    };
  }

  if (
    eventType === "payment.failed" ||
    eventType.endsWith(".failed") ||
    eventType.endsWith(".expired")
  ) {
    const orderId = orderIdFrom(attrs);
    if (!orderId) return { type: "ignored", eventType };
    const paidAttrs = record(attrs);
    return {
      type: "failed",
      eventType,
      orderId,
      checkoutId:
        resource.type === "checkout_session"
          ? text(resource.id)
          : text(attrs.checkout_session_id),
      paymentId: resource.type === "payment" ? text(resource.id) : text(attrs.payment_id),
      amountCents: positiveInteger(paidAttrs.amount),
      currency: text(paidAttrs.currency)?.toUpperCase() ?? null,
    };
  }

  return { type: "ignored", eventType };
}

function signaturesMatch(expected: string, provided: string): boolean {
  const left = Buffer.from(expected.toLowerCase());
  const right = Buffer.from(provided.toLowerCase());
  return left.length === right.length && timingSafeEqual(left, right);
}

export const paymongoProvider: PaymentProvider = {
  id: "paymongo",
  envKeys: ENV_KEYS,

  missingEnvKeys() {
    return ENV_KEYS.filter((name) => !process.env[name]?.trim());
  },

  isConfigured() {
    return this.missingEnvKeys().length === 0;
  },

  async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    const secretKey = process.env.PAYMONGO_SECRET_KEY?.trim();
    if (!secretKey) return { ok: false, reason: "not_configured" };

    try {
      const response = await fetch(`${PAYMONGO_API}/v2/checkout_sessions`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          data: {
            attributes: {
              line_items: [
                {
                  name: input.productName,
                  amount: input.amountCents,
                  currency: input.currency,
                  quantity: 1,
                },
              ],
              payment_method_types: ["card", "gcash", "qrph"],
              success_url: input.successUrl,
              cancel_url: input.cancelUrl,
              reference_number: input.reference ?? input.orderId,
              metadata: {
                order_id: input.orderId,
                tenant_id: input.tenantId,
                kind: input.kind,
              },
            },
          },
        }),
        signal: AbortSignal.timeout(15_000),
      });

      const json = await response.json().catch(() => null);
      const data = record(record(json).data);
      const attributes = record(data.attributes);
      const checkoutId = text(data.id);
      const checkoutUrl = text(attributes.checkout_url);
      if (!response.ok || !checkoutId || !checkoutUrl) {
        const errors = record(json).errors;
        const error = record(Array.isArray(errors) ? errors[0] : {});
        return {
          ok: false,
          reason: "provider_error",
          status: response.status,
          detail: text(error.detail) ?? text(error.title) ?? null,
        };
      }
      return { ok: true, checkoutId, checkoutUrl };
    } catch (cause) {
      return {
        ok: false,
        reason: "provider_error",
        status: null,
        detail: cause instanceof Error ? cause.message : String(cause),
      };
    }
  },

  verifyWebhook({ rawBody, signature }): WebhookVerificationResult {
    const secret = process.env.PAYMONGO_WEBHOOK_SECRET?.trim();
    if (!secret) return { ok: false, reason: "missing_secret" };
    if (!signature?.trim()) return { ok: false, reason: "missing_signature" };

    let timestamp = "";
    let testSignature = "";
    let liveSignature = "";
    for (const part of signature.split(",")) {
      const separator = part.indexOf("=");
      if (separator < 0) continue;
      const key = part.slice(0, separator).trim();
      const value = part.slice(separator + 1).trim();
      if (key === "t") timestamp = value;
      if (key === "te") testSignature = value;
      if (key === "li") liveSignature = value;
    }
    if (!timestamp || (!testSignature && !liveSignature)) {
      return { ok: false, reason: "malformed_signature" };
    }

    const expected = createHmac("sha256", secret)
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");
    const candidates = [testSignature, liveSignature].filter(Boolean);
    if (!candidates.some((candidate) => signaturesMatch(expected, candidate))) {
      return { ok: false, reason: "signature_mismatch" };
    }

    let json: unknown;
    try {
      json = JSON.parse(rawBody);
    } catch {
      return { ok: false, reason: "invalid_payload" };
    }

    return { ok: true, event: parseEvent(json) };
  },
};
