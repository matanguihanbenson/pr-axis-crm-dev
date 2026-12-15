import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError, databaseErrorDetail, toAppError } from "@/lib/errors";
import type {
  PaymentKind,
  PaymentOrder,
  PaymentOrderStatus,
  PaymentProviderId,
} from "@/lib/payments/types";
import type { Result } from "./result";

export type StartedPaymentOrder = {
  order: PaymentOrder;
  reused: boolean;
};

export type FulfilledPaymentOrder = {
  duplicate: boolean;
  kind: string;
  plan: string | null;
  slotId: string | null;
};

export type FailedPaymentOrder = {
  status: string;
  changed: boolean;
};

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function parseOrder(raw: unknown): PaymentOrder {
  const row = record(raw);
  const status: PaymentOrderStatus =
    row.status === "paid" || row.status === "failed" ? row.status : "pending";
  const provider: PaymentProviderId = row.provider === "polar" ? "polar" : "paymongo";
  const kind: PaymentKind = row.kind === "plan_upgrade" ? "plan_upgrade" : "slot";
  return {
    id: String(row.id ?? ""),
    tenantId: String(row.tenant_id ?? ""),
    userId: String(row.user_id ?? ""),
    provider,
    kind,
    plan: textOrNull(row.plan),
    amountCents: Number(row.amount_cents ?? 0),
    currency: String(row.currency ?? "PHP"),
    status,
    checkoutId: textOrNull(row.provider_checkout_id),
    checkoutUrl: textOrNull(row.checkout_url),
    paymentId: textOrNull(row.provider_payment_id),
    paidAt: textOrNull(row.paid_at),
    failedAt: textOrNull(row.failed_at),
    createdAt: String(row.created_at ?? ""),
  };
}

function mapStartError(error: {
  message: string;
  code?: string;
  details?: string;
  hint?: string;
}): AppError {
  const raw = error.message ?? "";
  const detail = databaseErrorDetail(error);

  const missingPrice = raw.match(/CRM_PAYMENT_PRICE_MISSING:([A-Za-z0-9_]+)/);
  if (missingPrice) {
    return new AppError("CRM_VALIDATION_FAILED", {
      detail: { ...detail, reason: "price_missing", key: missingPrice[1] },
    });
  }
  if (raw.includes("CRM_PAYMENT_NOT_UPGRADE")) {
    return new AppError("CRM_VALIDATION_FAILED", {
      detail: { ...detail, reason: "not_upgrade" },
    });
  }
  if (raw.includes("CRM_UNAUTHORIZED")) {
    return new AppError("CRM_UNAUTHORIZED", { detail });
  }
  if (raw.includes("CRM_CONFIG_MISSING")) {
    return new AppError("CRM_CONFIG_MISSING", { detail });
  }
  return new AppError("CRM_PAYMENT_START_FAILED", { detail });
}

/**
 * Create or reuse one pending order. The database reads the price from
 * system_settings, so the amount never comes from the browser. This runs on
 * the service role because the RPC is the only write path to payment_orders.
 */
export async function startPaymentOrder(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    userId: string;
    provider: PaymentProviderId;
    kind: PaymentKind;
    plan: string | null;
  },
): Promise<Result<StartedPaymentOrder>> {
  try {
    const { data, error } = await admin.rpc("create_payment_order", {
      p_tenant_id: input.tenantId,
      p_user_id: input.userId,
      p_kind: input.kind,
      p_plan: input.kind === "plan_upgrade" ? input.plan : null,
      p_provider: input.provider,
    });
    if (error) return { ok: false, error: mapStartError(error) };
    const row = record(data);
    return {
      ok: true,
      data: { order: parseOrder(row), reused: row.reused === true },
    };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_PAYMENT_START_FAILED") };
  }
}

export async function attachPaymentCheckout(
  admin: SupabaseClient,
  input: { orderId: string; tenantId: string; checkoutId: string; checkoutUrl: string },
): Promise<Result<null>> {
  try {
    const { data, error } = await admin
      .from("payment_orders")
      .update({
        provider_checkout_id: input.checkoutId,
        checkout_url: input.checkoutUrl,
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.orderId)
      .eq("tenant_id", input.tenantId)
      .select("id")
      .maybeSingle<{ id: string }>();
    if (error) {
      return {
        ok: false,
        error: new AppError("CRM_PAYMENT_START_FAILED", {
          detail: databaseErrorDetail(error),
        }),
      };
    }
    if (!data) {
      return {
        ok: false,
        error: new AppError("CRM_PAYMENT_START_FAILED", {
          detail: { reason: "order_not_found" },
        }),
      };
    }
    return { ok: true, data: null };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_PAYMENT_START_FAILED") };
  }
}

/** The owner reads their own order through the tenant-scoped RLS client. */
export async function readPaymentOrder(
  supabase: SupabaseClient,
  tenantId: string,
  orderId: string,
): Promise<Result<PaymentOrder | null>> {
  try {
    const { data, error } = await supabase
      .from("payment_orders")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("id", orderId)
      .maybeSingle<Record<string, unknown>>();
    if (error) {
      return {
        ok: false,
        error: new AppError("CRM_DATA_FAILED", { detail: databaseErrorDetail(error) }),
      };
    }
    return { ok: true, data: data ? parseOrder(data) : null };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_DATA_FAILED") };
  }
}

/**
 * Mark a pending order paid and apply its plan or slot exactly once. The
 * database locks the order and returns duplicate on a replay, so a second
 * webhook changes nothing.
 */
export async function fulfillPaymentOrder(
  admin: SupabaseClient,
  input: {
    orderId: string;
    amountCents: number;
    currency: string;
    checkoutId: string | null;
    paymentId: string | null;
  },
): Promise<Result<FulfilledPaymentOrder>> {
  try {
    const { data, error } = await admin.rpc("fulfill_payment_order", {
      p_order_id: input.orderId,
      p_paid_amount: input.amountCents,
      p_paid_currency: input.currency,
      p_checkout_id: input.checkoutId,
      p_payment_id: input.paymentId,
    });
    if (error) {
      return {
        ok: false,
        error: new AppError("CRM_PAYMENT_FULFILL_FAILED", {
          detail: databaseErrorDetail(error),
        }),
      };
    }
    const row = record(data);
    if (row.ok !== true) {
      return {
        ok: false,
        error: new AppError("CRM_PAYMENT_FULFILL_FAILED", {
          detail: { reason: typeof row.reason === "string" ? row.reason : "refused" },
        }),
      };
    }
    return {
      ok: true,
      data: {
        duplicate: row.duplicate === true,
        kind: String(row.kind ?? ""),
        plan: textOrNull(row.plan),
        slotId: textOrNull(row.slot_id),
      },
    };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_PAYMENT_FULFILL_FAILED") };
  }
}

/** Mark a pending order failed. A paid order stays paid; nothing else changes. */
export async function failPaymentOrder(
  admin: SupabaseClient,
  orderId: string,
): Promise<Result<FailedPaymentOrder>> {
  try {
    const { data, error } = await admin.rpc("fail_payment_order", {
      p_order_id: orderId,
    });
    if (error) {
      return {
        ok: false,
        error: new AppError("CRM_PAYMENT_FULFILL_FAILED", {
          detail: databaseErrorDetail(error),
        }),
      };
    }
    const row = record(data);
    if (row.ok !== true) {
      return {
        ok: false,
        error: new AppError("CRM_PAYMENT_FULFILL_FAILED", {
          detail: { reason: typeof row.reason === "string" ? row.reason : "refused" },
        }),
      };
    }
    return {
      ok: true,
      data: {
        status: String(row.status ?? "failed"),
        changed: row.changed === true,
      },
    };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_PAYMENT_FULFILL_FAILED") };
  }
}
