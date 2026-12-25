import "server-only";

import { verifyStandardWebhook } from "@/lib/webhooks/standard-signature";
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
  | {
      ok: false;
      reason: "provider_error" | "not_configured";
      status: number | null;
      detail: string | null;
    };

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

/** A charge can be zero when the days left are already paid. */
function nonNegativeInteger(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * The base URL is chosen only from POLAR_SANDBOX. True means sandbox, false
 * means live, and a missing or unknown value means "not configured", so a
 * sandbox token cannot reach the live host by accident when the flag is absent.
 */
export function polarBaseUrl(): string | null {
  // A test run points every call at one local server. Nothing else sets this.
  const override = process.env.POLAR_API_URL?.trim();
  if (override && /^https?:\/\//i.test(override)) return override.replace(/\/+$/, "");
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

export type PolarPendingUpdate = {
  productId: string | null;
  appliesAt: string | null;
};

export type PolarSubscription = {
  id: string;
  customerId: string | null;
  customerExternalId: string | null;
  metadataTenantId: string | null;
  productId: string | null;
  status: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  /** The change Polar holds for the next cycle, which our row may not know about. */
  pendingUpdate: PolarPendingUpdate | null;
  /** The charge this reply states for a change, when it states one. */
  chargeAmountCents: number | null;
  /** The Polar order the change created, when the reply names it. */
  chargeOrderId: string | null;
};

function parsePendingUpdate(raw: unknown): PolarPendingUpdate | null {
  if (raw === null || raw === undefined) return null;
  const data = record(raw);
  if (Object.keys(data).length === 0) return null;
  return {
    productId: text(data.product_id),
    appliesAt: timestampText(data.applies_at),
  };
}

function parseSubscription(raw: unknown): PolarSubscription | null {
  const data = record(raw);
  const id = text(data.id);
  if (!id) return null;
  return {
    id,
    customerId: text(record(data.customer).id) ?? text(data.customer_id),
    customerExternalId: text(record(data.customer).external_id),
    metadataTenantId: text(record(data.metadata).tenant_id),
    productId: text(data.product_id) ?? text(record(data.product).id),
    status: text(data.status),
    currentPeriodEnd: timestampText(data.current_period_end),
    cancelAtPeriodEnd: data.cancel_at_period_end === true,
    pendingUpdate: parsePendingUpdate(data.pending_update),
    chargeAmountCents:
      nonNegativeInteger(data.charge_amount) ??
      nonNegativeInteger(data.pending_amount) ??
      nonNegativeInteger(data.proration_amount),
    chargeOrderId: text(data.charge_order_id) ?? text(data.order_id),
  };
}

function polarAccess(): { token: string; baseUrl: string } | null {
  const token = process.env.POLAR_ACCESS_TOKEN?.trim();
  const baseUrl = polarBaseUrl();
  return token && baseUrl ? { token, baseUrl } : null;
}

async function readSubscriptionBody(response: Response): Promise<PolarSubscription | null> {
  const json = await response.json().catch(() => null);
  return parseSubscription(json);
}

/** The Polar product of one plan, created once and reused from system_settings. */
export async function polarPlanProduct(
  plan: "crm_system" | "full_automate",
): Promise<ApiResult<{ id: string }>> {
  const access = polarAccess();
  if (!access) return { ok: false, reason: "not_configured", status: null, detail: null };
  return ensureProduct(
    plan === "crm_system" ? "plan_crm_system" : "plan_full_automate",
    access.token,
    access.baseUrl,
  );
}

/** One subscription by id, as Polar holds it now. */
export async function readPolarSubscription(id: string): Promise<ApiResult<PolarSubscription>> {
  const access = polarAccess();
  if (!access) return { ok: false, reason: "not_configured", status: null, detail: null };
  try {
    const response = await fetch(`${access.baseUrl}/subscriptions/${encodeURIComponent(id)}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${access.token}` },
      signal: AbortSignal.timeout(15_000),
    });
    const subscription = await readSubscriptionBody(response);
    if (!response.ok || !subscription) {
      return { ok: false, reason: "provider_error", status: response.status, detail: null };
    }
    return { ok: true, data: subscription };
  } catch (cause) {
    return {
      ok: false,
      reason: "provider_error",
      status: null,
      detail: cause instanceof Error ? cause.message : String(cause),
    };
  }
}

/** The Polar customer of one business, matched by the external id we send at checkout. */
export async function findPolarCustomerIdByExternalId(
  externalId: string,
): Promise<ApiResult<string | null>> {
  const access = polarAccess();
  if (!access) return { ok: false, reason: "not_configured", status: null, detail: null };
  try {
    const response = await fetch(
      `${access.baseUrl}/customers/?external_id=${encodeURIComponent(externalId)}&limit=1`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${access.token}` },
        signal: AbortSignal.timeout(15_000),
      },
    );
    const json = await response.json().catch(() => null);
    if (!response.ok) {
      return { ok: false, reason: "provider_error", status: response.status, detail: null };
    }
    const items = Array.isArray(record(json).items) ? (record(json).items as unknown[]) : [];
    const first = items.map(record)[0];
    const id = first ? text(first.id) : null;
    return { ok: true, data: id };
  } catch (cause) {
    return {
      ok: false,
      reason: "provider_error",
      status: null,
      detail: cause instanceof Error ? cause.message : String(cause),
    };
  }
}

/** The live subscription of one Polar customer, when the id is not stored yet. */
export async function findPolarSubscriptionByCustomer(
  customerId: string,
): Promise<ApiResult<PolarSubscription | null>> {
  const access = polarAccess();
  if (!access) return { ok: false, reason: "not_configured", status: null, detail: null };
  try {
    const response = await fetch(
      `${access.baseUrl}/subscriptions/?customer_id=${encodeURIComponent(customerId)}&limit=50`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${access.token}` },
        signal: AbortSignal.timeout(15_000),
      },
    );
    const json = await response.json().catch(() => null);
    if (!response.ok) {
      return { ok: false, reason: "provider_error", status: response.status, detail: null };
    }
    const items = Array.isArray(record(json).items) ? (record(json).items as unknown[]) : [];
    for (const raw of items) {
      const subscription = parseSubscription(raw);
      if (!subscription) continue;
      if (subscription.status !== "active" && subscription.status !== "trialing") continue;
      return { ok: true, data: subscription };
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

/**
 * The charge a subscription change created, matched to the product the change
 * moved to. A newest-order guess is used only when exactly one unpaid order
 * matches that product, so another order on the business is never charged.
 */
async function readChangeCharge(
  subscriptionId: string,
  productId: string | null,
): Promise<{ amountCents: number | null; orderId: string | null }> {
  const access = polarAccess();
  if (!access) return { amountCents: null, orderId: null };
  try {
    const response = await fetch(
      `${access.baseUrl}/orders/?subscription_id=${encodeURIComponent(subscriptionId)}&limit=10`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${access.token}` },
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!response.ok) return { amountCents: null, orderId: null };
    const json = await response.json().catch(() => null);
    const items = Array.isArray(record(json).items) ? (record(json).items as unknown[]) : [];
    const orders = items
      .map(record)
      .map((order) => {
        const amountCents =
          nonNegativeInteger(order.subtotal_amount) ??
          nonNegativeInteger(order.total_amount) ??
          nonNegativeInteger(order.amount);
        if (amountCents === null) return null;
        const created = Date.parse(text(order.created_at) ?? "");
        return {
          id: text(order.id),
          amountCents,
          created: Number.isNaN(created) ? 0 : created,
          productId: text(order.product_id),
          metadataOrderId: text(record(order.metadata).order_id),
          paid: order.status === "paid" || order.paid === true,
        };
      })
      .filter(
        (order): order is {
          id: string | null;
          amountCents: number;
          created: number;
          productId: string | null;
          metadataOrderId: string | null;
          paid: boolean;
        } => order !== null,
      );

    const wanted = productId?.trim() ? orders.filter((order) => order.productId === productId) : [];
    const byMetadata = orders.find((order) => order.metadataOrderId);
    const unpaid = wanted.filter((order) => !order.paid);
    const match =
      (byMetadata && wanted.includes(byMetadata) ? byMetadata : undefined) ??
      (unpaid.length === 1 ? unpaid[0] : undefined) ??
      (wanted.length === 1 ? wanted[0] : undefined);
    if (!match) return { amountCents: null, orderId: null };
    return { amountCents: match.amountCents, orderId: match.id };
  } catch {
    return { amountCents: null, orderId: null };
  }
}

/**
 * The live subscription of one business, found without the customers scope.
 * Each subscription carries its customer's external id and our tenant id in
 * its metadata, so an exact match is safe. Nothing is guessed.
 */
/** Polar allows limit 100 and a page number. Twenty pages is 2,000 rows. */
const SUBSCRIPTION_PAGE_SIZE = 100;
const SUBSCRIPTION_MAX_PAGES = 20;

export async function findPolarSubscriptionByExternalId(
  externalId: string,
  onScanLimit?: (pages: number) => Promise<void> | void,
): Promise<ApiResult<PolarSubscription | null>> {
  const access = polarAccess();
  if (!access) return { ok: false, reason: "not_configured", status: null, detail: null };
  const wanted = externalId.trim();
  if (!wanted) return { ok: true, data: null };
  try {
    let page = 0;
    let limitHit = false;
    for (page = 1; page <= SUBSCRIPTION_MAX_PAGES; page += 1) {
      const response = await fetch(
        `${access.baseUrl}/subscriptions/?limit=${SUBSCRIPTION_PAGE_SIZE}&page=${page}`,
        {
          method: "GET",
          headers: { Authorization: `Bearer ${access.token}` },
          signal: AbortSignal.timeout(15_000),
        },
      );
      if (!response.ok) {
        return { ok: false, reason: "provider_error", status: response.status, detail: null };
      }
      const json = await response.json().catch(() => null);
      const items = Array.isArray(record(json).items) ? (record(json).items as unknown[]) : [];
      for (const raw of items) {
        const subscription = parseSubscription(raw);
        if (!subscription) continue;
        if (subscription.status !== "active" && subscription.status !== "trialing") continue;
        if (
          subscription.customerExternalId !== wanted &&
          subscription.metadataTenantId !== wanted
        ) {
          continue;
        }
        return { ok: true, data: subscription };
      }
      const maxPage = nonNegativeInteger(record(record(json).pagination).max_page);
      if (items.length < SUBSCRIPTION_PAGE_SIZE) break;
      if (maxPage !== null && page >= maxPage) break;
      if (page === SUBSCRIPTION_MAX_PAGES) {
        limitHit = true;
        break;
      }
    }
    if (limitHit && onScanLimit) await onScanLimit(page);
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

/** Undo a scheduled cancellation, so the subscription renews as before. */
export async function uncancelPolarSubscription(
  subscriptionId: string,
): Promise<ApiResult<PolarSubscription>> {
  const access = polarAccess();
  if (!access) return { ok: false, reason: "not_configured", status: null, detail: null };
  try {
    const response = await fetch(
      `${access.baseUrl}/subscriptions/${encodeURIComponent(subscriptionId)}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${access.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ cancel_at_period_end: false }),
        signal: AbortSignal.timeout(20_000),
      },
    );
    const subscription = await readSubscriptionBody(response);
    if (!response.ok || !subscription) {
      return { ok: false, reason: "provider_error", status: response.status, detail: null };
    }
    return { ok: true, data: subscription };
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
 * Drop the change Polar holds for the next cycle. Polar clears a scheduled
 * update only through its own field, so a product PATCH is not the undo.
 */
export async function clearPolarPendingUpdate(
  subscriptionId: string,
): Promise<ApiResult<PolarSubscription>> {
  const access = polarAccess();
  if (!access) return { ok: false, reason: "not_configured", status: null, detail: null };
  try {
    const response = await fetch(
      `${access.baseUrl}/subscriptions/${encodeURIComponent(subscriptionId)}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${access.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ pending_update: null }),
        signal: AbortSignal.timeout(20_000),
      },
    );
    const subscription = await readSubscriptionBody(response);
    if (!response.ok || !subscription) {
      return { ok: false, reason: "provider_error", status: response.status, detail: null };
    }
    return { ok: true, data: subscription };
  } catch (cause) {
    return {
      ok: false,
      reason: "provider_error",
      status: null,
      detail: cause instanceof Error ? cause.message : String(cause),
    };
  }
}

/** The read-back the PATCH path uses when it cannot see the reply. */
const UNKNOWN_STATE = "unknown_state";

async function confirmApplied(
  input: { subscriptionId: string; productId: string },
  status: number | null,
): Promise<ApiResult<PolarSubscription>> {
  const check = await readPolarSubscription(input.subscriptionId);
  if (!check.ok) {
    return { ok: false, reason: "provider_error", status, detail: UNKNOWN_STATE };
  }
  if (check.data.productId !== input.productId) {
    return { ok: false, reason: "provider_error", status, detail: null };
  }
  const charge = await readChangeCharge(check.data.id, input.productId);
  return {
    ok: true,
    data: {
      ...check.data,
      chargeAmountCents: charge.amountCents,
      chargeOrderId: check.data.chargeOrderId ?? charge.orderId,
    },
  };
}

/**
 * Move one live subscription to another product now. Polar bills the difference
 * for the days left in the month when the plan starts at once, and the reply is
 * read for the amount it charged, or the order that carries it.
 */
export async function changePolarSubscription(input: {
  subscriptionId: string;
  productId: string;
  /** "next_period" schedules the product change for the next bill, with no charge today. */
  proration?: "invoice" | "next_period";
}): Promise<ApiResult<PolarSubscription>> {
  const access = polarAccess();
  if (!access) return { ok: false, reason: "not_configured", status: null, detail: null };
  try {
    const response = await fetch(
      `${access.baseUrl}/subscriptions/${encodeURIComponent(input.subscriptionId)}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${access.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          product_id: input.productId,
          proration_behavior: input.proration ?? "invoice",
        }),
        signal: AbortSignal.timeout(20_000),
      },
    );
    const subscription = await readSubscriptionBody(response);
    if (!response.ok || !subscription) {
      return await confirmApplied(input, response.status);
    }
    if (subscription.chargeAmountCents === null) {
      const charge = await readChangeCharge(subscription.id, input.productId);
      return {
        ok: true,
        data: {
          ...subscription,
          chargeAmountCents: charge.amountCents,
          chargeOrderId: subscription.chargeOrderId ?? charge.orderId,
        },
      };
    }
    return { ok: true, data: subscription };
  } catch (cause) {
    // A timeout or a lost reply does not mean nothing happened. Read once.
    const recovered = await confirmApplied(input, null);
    if (recovered.ok || recovered.detail === UNKNOWN_STATE) return recovered;
    return {
      ok: false,
      reason: "provider_error",
      status: null,
      detail: cause instanceof Error ? cause.message : String(cause),
    };
  }
}

/** Cancel one subscription at the end of its paid month. Polar keeps it live until then. */
export async function cancelPolarSubscription(
  subscriptionId: string,
): Promise<ApiResult<PolarSubscription>> {
  const access = polarAccess();
  if (!access) return { ok: false, reason: "not_configured", status: null, detail: null };
  try {
    const response = await fetch(
      `${access.baseUrl}/subscriptions/${encodeURIComponent(subscriptionId)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${access.token}` },
        signal: AbortSignal.timeout(20_000),
      },
    );
    const subscription = await readSubscriptionBody(response);
    if (!response.ok || !subscription) {
      return { ok: false, reason: "provider_error", status: response.status, detail: null };
    }
    return { ok: true, data: subscription };
  } catch (cause) {
    return {
      ok: false,
      reason: "provider_error",
      status: null,
      detail: cause instanceof Error ? cause.message : String(cause),
    };
  }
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
      customerId: text(customer.id) ?? text(data.customer_id),
      customerEmail: text(customer.email) ?? text(data.customer_email),
      metadataKind: text(metadata.kind),
      plan: text(metadata.plan),
      subscriptionId: text(data.subscription_id),
      currentPeriodEnd:
        timestampText(data.current_period_end) ??
        timestampText(record(data.subscription).current_period_end),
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
      customerId: text(customer.id) ?? text(data.customer_id),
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
      customerId: text(customer.id) ?? text(data.customer_id),
      currentPeriodEnd:
        timestampText(data.current_period_end) ?? timestampText(data.ends_at),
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
      customerId: text(customer.id) ?? text(data.customer_id),
      currentPeriodEnd:
        timestampText(data.current_period_end) ?? timestampText(data.ends_at),
      occurredAt: timestampText(root.timestamp),
    };
  }

  return { type: "ignored", eventType };
}

/** The Polar keys a checkout and its webhook need, as a plain yes or no. */
export function polarConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.POLAR_ACCESS_TOKEN?.trim() && env.POLAR_WEBHOOK_SECRET?.trim());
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
    const checked = verifyStandardWebhook({
      rawBody,
      id: webhookId,
      timestamp: webhookTimestamp,
      signature,
      secret: secret ?? "",
    });
    if (!checked.ok) return { ok: false, reason: checked.reason };
    return { ok: true, event: parseEvent(checked.json) };
  },
};
