import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { readModuleProduct } from "@/lib/db/module-store";
import { getSystemSetting, setSystemSettingInternal } from "@/lib/db/systemSettings";
import type { PaymentWebhookEvent } from "./types";
import type {
  CreateCheckoutInput,
  CreateCheckoutResult,
  PaymentProvider,
  WebhookVerificationResult,
} from "./provider";

const POLAR_SANDBOX_API = "https://sandbox-api.polar.sh/v1";
const POLAR_LIVE_API = "https://api.polar.sh/v1";
const ENV_KEYS = ["POLAR_ACCESS_TOKEN", "POLAR_WEBHOOK_SECRET", "POLAR_SANDBOX"] as const;

/** Standard Webhooks time tolerance. Polar signs within five minutes. */
const WEBHOOK_TOLERANCE_SECONDS = 300;

const PRODUCT_SETTINGS = {
  plan_crm_system: {
    key: "plan_price_crm_system",
    setting: "polar_product_plan_crm_system",
    name: "Growth monthly",
    interval: "month" as const,
  },
  plan_full_automate: {
    key: "plan_price_full_automate",
    setting: "polar_product_plan_full_automate",
    name: "Agency monthly",
    interval: "month" as const,
  },
  slot_once: {
    key: "business_slot_price",
    setting: "polar_product_slot_once",
    name: "Extra business slot",
    interval: null,
  },
  slot_monthly: {
    key: "business_slot_monthly",
    setting: "polar_product_slot_monthly",
    name: "Extra business slot monthly",
    interval: "month" as const,
  },
} as const;

type ProductKey = keyof typeof PRODUCT_SETTINGS;

type StoredProduct = {
  id: string;
  amountCents: number;
  currency: string;
  interval: "month" | null;
};

type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; reason: "provider_error"; status: number | null; detail: string | null };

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

/**
 * The base URL is chosen only from POLAR_SANDBOX. True means sandbox, false
 * means live, and a missing or unknown value means "not configured", so a
 * sandbox token cannot reach the live host by accident when the flag is absent.
 */
export function polarBaseUrl(): string | null {
  const flag = process.env.POLAR_SANDBOX?.trim().toLowerCase();
  if (flag === "true") return POLAR_SANDBOX_API;
  if (flag === "false") return POLAR_LIVE_API;
  return null;
}

function productFor(kind: CreateCheckoutInput["kind"], plan: string | null): ProductKey | null {
  if (kind === "slot") return "slot_once";
  if (plan === "crm_system") return "plan_crm_system";
  if (plan === "full_automate") return "plan_full_automate";
  return null;
}

function parseStoredProduct(raw: string | null): StoredProduct | null {
  if (!raw) return null;
  try {
    const json = record(JSON.parse(raw));
    const id = text(json.id);
    const amountCents = positiveInteger(json.amountCents);
    const currency = text(json.currency)?.toUpperCase() ?? null;
    const interval = json.interval === "month" ? "month" : null;
    if (!id || amountCents === null || !currency) return null;
    return { id, amountCents, currency, interval };
  } catch {
    return null;
  }
}

async function findExistingProduct(input: {
  token: string;
  baseUrl: string;
  name: string;
  amountCents: number;
  currency: string;
  interval: "month" | null;
}): Promise<ApiResult<{ id: string } | null>> {
  try {
    const response = await fetch(`${input.baseUrl}/products/?limit=100`, {
      method: "GET",
      headers: { Authorization: `Bearer ${input.token}` },
      signal: AbortSignal.timeout(15_000),
    });
    const json = await response.json().catch(() => null);
    if (!response.ok) {
      const data = record(json);
      return {
        ok: false,
        reason: "provider_error",
        status: response.status,
        detail: text(data.detail) ?? text(data.message) ?? text(data.error) ?? null,
      };
    }
    const items = Array.isArray(record(json).items) ? (record(json).items as unknown[]) : [];
    for (const raw of items) {
      const item = record(raw);
      if (item.is_archived === true) continue;
      if (text(item.name) !== input.name) continue;
      const interval = item.recurring_interval === "month" ? "month" : null;
      if (interval !== input.interval) continue;
      const prices = Array.isArray(item.prices) ? item.prices.map(record) : [];
      const priceMatches = prices.some(
        (price) =>
          price.amount_type === "fixed" &&
          positiveInteger(price.price_amount) === input.amountCents &&
          text(price.price_currency)?.toUpperCase() === input.currency,
      );
      if (!priceMatches) continue;
      const id = text(item.id);
      if (id) return { ok: true, data: { id } };
    }
    return { ok: true, data: null };
  } catch (cause) {
    return {
      ok: false,
      reason: "provider_error",
      status: null,
      detail: cause instanceof Error ? cause.message : String(cause),
    };
  }
}

async function createPolarProduct(input: {
  token: string;
  baseUrl: string;
  name: string;
  amountCents: number;
  currency: string;
  interval: "month" | null;
}): Promise<ApiResult<{ id: string }>> {
  const body: Record<string, unknown> = {
    name: input.name,
    prices: [
      {
        amount_type: "fixed",
        price_amount: input.amountCents,
        price_currency: input.currency.toLowerCase(),
      },
    ],
  };
  if (input.interval) body.recurring_interval = input.interval;

  try {
    const response = await fetch(`${input.baseUrl}/products/`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const json = await response.json().catch(() => null);
    const data = record(json);
    const id = text(data.id);
    if (!response.ok || !id) {
      return {
        ok: false,
        reason: "provider_error",
        status: response.status,
        detail: text(data.detail) ?? text(data.message) ?? text(data.error) ?? null,
      };
    }
    return { ok: true, data: { id } };
  } catch (cause) {
    return {
      ok: false,
      reason: "provider_error",
      status: null,
      detail: cause instanceof Error ? cause.message : String(cause),
    };
  }
}

/**
 * Ensure one Polar product and price exist with the current system_settings
 * amount. The id is stored in system_settings, so later checkouts reuse it and
 * do not create products again. A changed price creates one replacement and
 * updates the stored id.
 */
async function ensureStoredProduct(
  spec: {
    name: string;
    amountCents: number;
    interval: "month" | null;
    settingKey: string;
  },
  token: string,
  baseUrl: string,
): Promise<ApiResult<{ id: string }>> {
  const stored = parseStoredProduct(await getSystemSetting(spec.settingKey));
  if (
    stored &&
    stored.amountCents === spec.amountCents &&
    stored.currency === "USD" &&
    stored.interval === spec.interval
  ) {
    return { ok: true, data: { id: stored.id } };
  }

  const existing = await findExistingProduct({
    token,
    baseUrl,
    name: spec.name,
    amountCents: spec.amountCents,
    currency: "USD",
    interval: spec.interval,
  });
  if (!existing.ok) return existing;

  const created = existing.data
    ? { ok: true as const, data: existing.data }
    : await createPolarProduct({
        token,
        baseUrl,
        name: spec.name,
        amountCents: spec.amountCents,
        currency: "USD",
        interval: spec.interval,
      });
  if (!created.ok) return created;

  const next: StoredProduct = {
    id: created.data.id,
    amountCents: spec.amountCents,
    currency: "USD",
    interval: spec.interval,
  };
  try {
    await setSystemSettingInternal(spec.settingKey, JSON.stringify(next));
  } catch (cause) {
    return {
      ok: false,
      reason: "provider_error",
      status: null,
      detail: cause instanceof Error ? cause.message : String(cause),
    };
  }
  return created;
}

async function ensureProduct(
  key: ProductKey,
  token: string,
  baseUrl: string,
): Promise<ApiResult<{ id: string }>> {
  const spec = PRODUCT_SETTINGS[key];
  const rawAmount = await getSystemSetting(spec.key);
  const amountCents = rawAmount && /^\d+$/.test(rawAmount.trim()) ? Number(rawAmount.trim()) : null;
  if (amountCents === null || !Number.isSafeInteger(amountCents) || amountCents <= 0) {
    return { ok: false, reason: "provider_error", status: null, detail: `${spec.key} is not set` };
  }
  return ensureStoredProduct(
    { name: spec.name, amountCents, interval: spec.interval, settingKey: spec.setting },
    token,
    baseUrl,
  );
}

async function ensureModuleProduct(
  code: string | null,
  billing: "once" | "month" | null,
  token: string,
  baseUrl: string,
): Promise<ApiResult<{ id: string }>> {
  if (!code || !billing) {
    return { ok: false, reason: "provider_error", status: null, detail: "module order has no product" };
  }
  const product = await readModuleProduct(code);
  if (!product.ok || !product.data || !product.data.active) {
    return { ok: false, reason: "provider_error", status: null, detail: "module product is not sellable" };
  }
  const amountCents =
    billing === "month" ? product.data.priceMonthlyCents : product.data.priceOnceCents;
  if (amountCents === null || amountCents <= 0) {
    return { ok: false, reason: "provider_error", status: null, detail: "module price is not set" };
  }
  return ensureStoredProduct(
    {
      name: `Module: ${product.data.name}`,
      amountCents,
      interval: billing === "month" ? "month" : null,
      settingKey: `polar_product_module_${code}_${billing}`,
    },
    token,
    baseUrl,
  );
}

/**
 * Create any missing product once, then return the product for this order.
 * Slot monthly is created too when its maintenance price is configured.
 */
async function ensureCatalog(
  input: CreateCheckoutInput,
  token: string,
  baseUrl: string,
): Promise<ApiResult<{ id: string }>> {
  const target = productFor(input.kind, input.plan);
  if (!target) {
    return { ok: false, reason: "provider_error", status: null, detail: "no Polar product for order" };
  }

  const keys: ProductKey[] = [
    "plan_crm_system",
    "plan_full_automate",
    "slot_once",
    "slot_monthly",
  ];
  let targetId: string | null = null;
  for (const key of keys) {
    if (key === "slot_monthly") {
      const raw = await getSystemSetting(PRODUCT_SETTINGS[key].key);
      if (!raw || !/^\d+$/.test(raw.trim()) || Number(raw.trim()) <= 0) continue;
    }
    const ensured = await ensureProduct(key, token, baseUrl);
    if (!ensured.ok) {
      if (key === target) return ensured;
      continue;
    }
    if (key === target) targetId = ensured.data.id;
  }

  if (!targetId) {
    return { ok: false, reason: "provider_error", status: null, detail: "Polar product was not created" };
  }
  return { ok: true, data: { id: targetId } };
}

function secretKeys(secret: string): Buffer[] {
  const keys: Buffer[] = [Buffer.from(secret, "utf8")];
  if (secret.startsWith("whsec_")) {
    const decoded = Buffer.from(secret.slice("whsec_".length), "base64");
    if (decoded.length > 0) keys.unshift(decoded);
  }
  return keys;
}

function signatureMatches(expected: Buffer, provided: Buffer): boolean {
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}

function timestampText(value: unknown): string | null {
  const raw = text(value);
  if (!raw) return null;
  return Number.isNaN(Date.parse(raw)) ? null : raw;
}

export type PolarProductMapping =
  | { kind: "plan_upgrade"; plan: "crm_system" | "full_automate" }
  | { kind: "slot" };

/**
 * Match a Polar product id from a signed order back to the plan or slot this
 * app sells. The id is stored in system_settings when the checkout is made.
 */
export async function resolvePolarProduct(
  productId: string | null,
): Promise<PolarProductMapping | null> {
  const id = productId?.trim();
  if (!id) return null;
  const mappings: Array<{ setting: string; mapping: PolarProductMapping }> = [
    { setting: PRODUCT_SETTINGS.plan_crm_system.setting, mapping: { kind: "plan_upgrade", plan: "crm_system" } },
    { setting: PRODUCT_SETTINGS.plan_full_automate.setting, mapping: { kind: "plan_upgrade", plan: "full_automate" } },
    { setting: PRODUCT_SETTINGS.slot_once.setting, mapping: { kind: "slot" } },
    { setting: PRODUCT_SETTINGS.slot_monthly.setting, mapping: { kind: "slot" } },
  ];
  for (const entry of mappings) {
    const stored = parseStoredProduct(await getSystemSetting(entry.setting));
    if (stored?.id === id) return entry.mapping;
  }
  return null;
}

function parseEvent(json: unknown): PaymentWebhookEvent {
  const root = record(json);
  const eventType = text(root.type) ?? "";
  const data = record(root.data);

  if (!eventType) return { type: "ignored", eventType: "" };

  if (eventType === "order.paid") {
    const metadata = record(data.metadata);
    const customer = record(data.customer);
    // Polar puts the product price in subtotal_amount/total_amount and the net
    // after tax in net_amount. The order row stores the price the buyer paid,
    // so prefer subtotal then total; net is only a last resort.
    const amountCandidates = [
      positiveInteger(data.subtotal_amount),
      positiveInteger(data.total_amount),
      positiveInteger(data.net_amount),
      positiveInteger(data.amount),
    ].filter((value, index, all): value is number => value !== null && all.indexOf(value) === index);
    const amountCents = amountCandidates[0] ?? null;
    const currency = text(data.currency)?.toUpperCase() ?? null;
    if (amountCents === null || !currency) {
      return { type: "ignored", eventType };
    }
    const orderId = text(metadata.order_id) ?? "";
    const productId = text(data.product_id) ?? text(record(data.product).id);
    return {
      type: "paid",
      eventType,
      orderId,
      tenantId:
        text(metadata.tenant_id) ??
        text(data.external_customer_id) ??
        text(customer.external_id),
      checkoutId: text(data.checkout_id),
      paymentId: text(data.id),
      amountCents,
      amountCandidates,
      currency,
      productId,
      customerEmail: text(customer.email) ?? text(data.customer_email),
      metadataKind: text(metadata.kind),
      plan: text(metadata.plan),
      subscriptionId: text(data.subscription_id),
      billing: text(metadata.billing),
      moduleCode: text(metadata.module_code),
      occurredAt: timestampText(root.timestamp),
    };
  }

  // A failed subscription renewal starts the seven day grace on the account.
  if (eventType === "subscription.past_due") {
    const metadata = record(data.metadata);
    const customer = record(data.customer);
    const amountCents =
      positiveInteger(data.net_amount) ??
      positiveInteger(data.total_amount) ??
      positiveInteger(data.amount);
    const currency = text(data.currency)?.toUpperCase() ?? null;
    return {
      type: "subscription_failed",
      eventType,
      tenantId: text(metadata.tenant_id) ?? text(customer.external_id),
      orderId: text(metadata.order_id) ?? text(data.order_id),
      failedAt: timestampText(root.timestamp),
      resourceId: text(data.id),
      occurredAt: timestampText(root.timestamp),
      amountCents,
      currency,
    };
  }

  // Cancellation and revocation are saved as lifecycle history. They are not
  // failed payments, so they start no grace.
  if (eventType === "subscription.canceled" || eventType === "subscription.revoked") {
    const metadata = record(data.metadata);
    const customer = record(data.customer);
    return {
      type: eventType === "subscription.canceled" ? "subscription_canceled" : "subscription_revoked",
      eventType,
      tenantId: text(metadata.tenant_id) ?? text(customer.external_id),
      orderId: text(metadata.order_id) ?? text(data.order_id),
      resourceId: text(data.id),
      occurredAt: timestampText(root.timestamp),
    };
  }

  // A recovered subscription puts the plan back at once. Refund and pause
  // events are not failed payments and stay ignored.
  if (
    eventType === "subscription.active" ||
    eventType === "subscription.resumed" ||
    eventType === "subscription.uncanceled" ||
    (eventType === "subscription.updated" && text(data.status) === "active")
  ) {
    const metadata = record(data.metadata);
    const customer = record(data.customer);
    return {
      type: "subscription_paid",
      eventType,
      tenantId: text(metadata.tenant_id) ?? text(customer.external_id),
      orderId: text(metadata.order_id) ?? text(data.order_id),
      resourceId: text(data.id),
      occurredAt: timestampText(root.timestamp),
    };
  }

  return { type: "ignored", eventType };
}

export const polarProvider: PaymentProvider = {
  id: "polar",
  envKeys: ENV_KEYS,

  missingEnvKeys() {
    return ENV_KEYS.filter((name) => !process.env[name]?.trim());
  },

  isConfigured() {
    return this.missingEnvKeys().length === 0 && polarBaseUrl() !== null;
  },

  async createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult> {
    const token = process.env.POLAR_ACCESS_TOKEN?.trim();
    const baseUrl = polarBaseUrl();
    if (!token || !baseUrl) return { ok: false, reason: "not_configured" };

    try {
      const product =
        input.kind === "module_purchase"
          ? await ensureModuleProduct(
              input.moduleCode ?? null,
              input.billing ?? null,
              token,
              baseUrl,
            )
          : await ensureCatalog(input, token, baseUrl);
      if (!product.ok) return product;

      const metadata: Record<string, string> = {
        order_id: input.orderId,
        tenant_id: input.tenantId,
        kind: input.kind,
      };
      if (input.plan) metadata.plan = input.plan;
      if (input.moduleCode) metadata.module_code = input.moduleCode;
      if (input.billing) metadata.billing = input.billing;

      const response = await fetch(`${baseUrl}/checkouts/`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          products: [product.data.id],
          success_url: input.successUrl,
          return_url: input.cancelUrl,
          external_customer_id: input.tenantId,
          allow_discount_codes: false,
          metadata,
        }),
        signal: AbortSignal.timeout(15_000),
      });

      const json = await response.json().catch(() => null);
      const data = record(json);
      const checkoutId = text(data.id);
      const checkoutUrl = text(data.url);
      if (!response.ok || !checkoutId || !checkoutUrl) {
        return {
          ok: false,
          reason: "provider_error",
          status: response.status,
          detail: text(data.detail) ?? text(data.message) ?? text(data.error) ?? null,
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

  verifyWebhook({ rawBody, signature, webhookId, webhookTimestamp }): WebhookVerificationResult {
    const secret = process.env.POLAR_WEBHOOK_SECRET?.trim();
    if (!secret) return { ok: false, reason: "missing_secret" };
    if (!signature?.trim()) return { ok: false, reason: "missing_signature" };

    const id = webhookId?.trim() ?? "";
    const timestamp = webhookTimestamp?.trim() ?? "";
    if (!id || !/^\d+$/.test(timestamp)) {
      return { ok: false, reason: "malformed_signature" };
    }

    const now = Math.floor(Date.now() / 1000);
    if (Math.abs(now - Number(timestamp)) > WEBHOOK_TOLERANCE_SECONDS) {
      return { ok: false, reason: "stale_timestamp" };
    }

    const provided = signature
      .split(" ")
      .map((part) => part.trim())
      .filter((part) => part.startsWith("v1,"))
      .map((part) => part.slice(3))
      .filter(Boolean);
    if (provided.length === 0) return { ok: false, reason: "malformed_signature" };

    const payload = `${id}.${timestamp}.${rawBody}`;
    const keys = secretKeys(secret);
    const candidates = keys.flatMap((key) => [
      createHmac("sha256", key).update(payload).digest("base64"),
      createHmac("sha256", key).update(payload).digest("hex"),
    ]);
    const matched = provided.some((value) => {
      const bytes = Buffer.from(value);
      return candidates.some((candidate) =>
        signatureMatches(Buffer.from(candidate), bytes),
      );
    });
    if (!matched) return { ok: false, reason: "signature_mismatch" };

    let json: unknown;
    try {
      json = JSON.parse(rawBody);
    } catch {
      return { ok: false, reason: "invalid_payload" };
    }

    return { ok: true, event: parseEvent(json) };
  },
};
