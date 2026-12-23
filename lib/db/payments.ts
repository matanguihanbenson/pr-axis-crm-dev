import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { planActivityLabel } from "@/lib/activity";
import { AppError, databaseErrorDetail, toAppError } from "@/lib/errors";
import type {
  ModuleBilling,
  PaymentKind,
  PaymentOrder,
  PaymentOrderStatus,
  PaymentProviderId,
} from "@/lib/payments/types";
import { AUTOMATIC_ACTOR, recordActivity } from "./activity";
import { readModuleProduct } from "./module-store";
import { settleUpgradeEnding } from "./tenant-plan";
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
  moduleCode: string | null;
  granted: boolean;
};

export type FailedPaymentOrder = {
  status: string;
  changed: boolean;
};

export type PaymentGraceResult = {
  changed: boolean;
  duplicate: boolean;
  state: "current" | "grace" | "dropped";
  plan: string;
  failedAt: string | null;
  graceEndsAt: string | null;
  restorePlan: string | null;
};

export type PaymentGraceAccount = {
  tenantId: string;
  businessName: string;
  plan: string;
  state: "grace" | "dropped";
  failedAt: string | null;
  graceEndsAt: string | null;
  restorePlan: string | null;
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
  const kind: PaymentKind =
    row.kind === "plan_upgrade" || row.kind === "module_purchase" ? row.kind : "slot";
  const billing: ModuleBilling | null = row.billing === "month" ? "month" : row.billing === "once" ? "once" : null;
  return {
    id: String(row.id ?? ""),
    tenantId: String(row.tenant_id ?? ""),
    userId: String(row.user_id ?? ""),
    provider,
    kind,
    plan: textOrNull(row.plan),
    moduleCode: textOrNull(row.module_code),
    billing,
    amountCents: Number(row.amount_cents ?? 0),
    currency: String(row.currency ?? "PHP"),
    status,
    checkoutId: textOrNull(row.provider_checkout_id),
    checkoutUrl: textOrNull(row.checkout_url),
    paymentId: textOrNull(row.provider_payment_id),
    reference: textOrNull(row.reference),
    paidAt: textOrNull(row.paid_at),
    failedAt: textOrNull(row.failed_at),
    customerEmail: textOrNull(row.customer_email),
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
  if (raw.includes("CRM_MODULE_ONE_TIME_REFUSED")) {
    return new AppError("CRM_VALIDATION_FAILED", {
      detail: { ...detail, reason: "module_one_time_refused" },
    });
  }
  if (raw.includes("CRM_MODULE_ALREADY_OWNED")) {
    return new AppError("CRM_VALIDATION_FAILED", {
      detail: { ...detail, reason: "module_already_owned" },
    });
  }
  if (raw.includes("CRM_MODULE_NOT_SELLABLE")) {
    return new AppError("CRM_VALIDATION_FAILED", {
      detail: { ...detail, reason: "module_not_sellable" },
    });
  }
  if (raw.includes("CRM_MODULE_PRICE_MISSING")) {
    return new AppError("CRM_VALIDATION_FAILED", {
      detail: { ...detail, reason: "module_price_missing" },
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
    moduleCode?: string | null;
    billing?: ModuleBilling | null;
  },
): Promise<Result<StartedPaymentOrder>> {
  try {
    const { data, error } = await admin.rpc(
      input.kind === "module_purchase" ? "create_module_payment_order" : "create_payment_order",
      input.kind === "module_purchase"
        ? {
            p_tenant_id: input.tenantId,
            p_user_id: input.userId,
            p_provider: input.provider,
            p_module_code: input.moduleCode ?? null,
            p_billing: input.billing ?? null,
          }
        : {
            p_tenant_id: input.tenantId,
            p_user_id: input.userId,
            p_kind: input.kind,
            p_plan: input.kind === "plan_upgrade" ? input.plan : null,
            p_provider: input.provider,
          },
    );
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
/** The owner reads this business's payment history through the tenant-scoped RLS client. */
export async function listTenantPaymentOrders(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<PaymentOrder[]>> {
  try {
    const { data, error } = await supabase
      .from("payment_orders")
      .select("*")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false });
    if (error) {
      return {
        ok: false,
        error: new AppError("CRM_DATA_FAILED", { detail: databaseErrorDetail(error) }),
      };
    }
    return { ok: true, data: (data ?? []).map(parseOrder) };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_DATA_FAILED") };
  }
}

export async function fulfillPaymentOrder(
  admin: SupabaseClient,
  input: {
    orderId: string;
    amountCents: number;
    currency: string;
    checkoutId: string | null;
    paymentId: string | null;
    customerEmail?: string | null;
  },
): Promise<Result<FulfilledPaymentOrder>> {
  try {
    const { data, error } = await admin.rpc("fulfill_payment_order", {
      p_order_id: input.orderId,
      p_paid_amount: input.amountCents,
      p_paid_currency: input.currency,
      p_checkout_id: input.checkoutId,
      p_payment_id: input.paymentId,
      p_customer_email: input.customerEmail ?? null,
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
    const fulfilled: FulfilledPaymentOrder = {
      duplicate: row.duplicate === true,
      kind: String(row.kind ?? ""),
      plan: textOrNull(row.plan),
      slotId: textOrNull(row.slot_id),
      moduleCode: textOrNull(row.module_code),
      granted: row.granted === true,
    };
    if (!fulfilled.duplicate) {
      // Service-role read: the paid order id names the business for the activity log entry.
      const order = await admin
        .from("payment_orders")
        .select("tenant_id")
        .eq("id", input.orderId)
        .maybeSingle<{ tenant_id: string }>();
      const tenantId = order.data?.tenant_id;
      if (tenantId) {
        if (fulfilled.kind === "plan_upgrade" && fulfilled.plan) {
          await recordActivity({
            tenantId,
            actor: AUTOMATIC_ACTOR,
            action: "plan.changed",
            targetType: "plan",
            targetLabel: planActivityLabel(fulfilled.plan),
          });
          // A paid upgrade removes any old ending, so no later move drops the plan.
          await settleUpgradeEnding(admin, { tenantId, plan: fulfilled.plan });
        } else if (fulfilled.kind === "module_purchase" && fulfilled.moduleCode) {
          const product = await readModuleProduct(fulfilled.moduleCode);
          await recordActivity({
            tenantId,
            actor: AUTOMATIC_ACTOR,
            action: "module.bought",
            targetType: "module",
            targetLabel: product.ok && product.data?.name ? product.data.name : fulfilled.moduleCode,
          });
        }
      }
    }
    return { ok: true, data: fulfilled };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_PAYMENT_FULFILL_FAILED") };
  }
}

/** Mark a pending order failed. A paid order stays paid; nothing else changes. */
export async function startPaymentGrace(
  admin: SupabaseClient,
  input: { tenantId: string; failedAt?: string | null },
): Promise<Result<PaymentGraceResult>> {
  try {
    const { data, error } = await admin.rpc("start_payment_grace", {
      p_tenant_id: input.tenantId,
      p_failed_at: input.failedAt ?? null,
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
    const state = row.state === "grace" || row.state === "dropped" ? row.state : "current";
    const plan = String(row.plan ?? "");
    if (row.changed === true && state === "dropped" && plan) {
      await recordActivity({
        tenantId: input.tenantId,
        actor: AUTOMATIC_ACTOR,
        action: "plan.changed",
        targetType: "plan",
        targetLabel: planActivityLabel(plan),
      });
    }
    return {
      ok: true,
      data: {
        changed: row.changed === true,
        duplicate: row.duplicate === true,
        state,
        plan,
        failedAt: textOrNull(row.failed_at),
        graceEndsAt: textOrNull(row.grace_ends_at),
        restorePlan: textOrNull(row.restore_plan),
      },
    };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_PAYMENT_FULFILL_FAILED") };
  }
}

export async function restorePaymentGrace(
  admin: SupabaseClient,
  input: { tenantId: string; plan?: string | null },
): Promise<Result<{ changed: boolean; state: string; plan: string; previousState: string | null }>> {
  try {
    const { data, error } = await admin.rpc("restore_payment_grace", {
      p_tenant_id: input.tenantId,
      p_plan: input.plan ?? null,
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
    const restored = {
      changed: row.changed === true,
      state: String(row.state ?? "current"),
      plan: String(row.plan ?? ""),
      previousState: textOrNull(row.previous_state),
    };
    if (restored.changed && restored.previousState === "dropped" && restored.plan) {
      await recordActivity({
        tenantId: input.tenantId,
        actor: AUTOMATIC_ACTOR,
        action: "plan.changed",
        targetType: "plan",
        targetLabel: planActivityLabel(restored.plan),
      });
    }
    return { ok: true, data: restored };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_PAYMENT_FULFILL_FAILED") };
  }
}

export async function readPaymentGraceState(
  admin: SupabaseClient,
  tenantId: string,
): Promise<Result<PaymentGraceResult & { daysLeft: number; readOnlyAt: string | null }>> {
  try {
    const { data, error } = await admin.rpc("payment_grace_state", {
      p_tenant_id: tenantId,
    });
    if (error) {
      return {
        ok: false,
        error: new AppError("CRM_DATA_FAILED", { detail: databaseErrorDetail(error) }),
      };
    }
    const row = record(data);
    const state = row.state === "grace" || row.state === "dropped" ? row.state : "current";
    const days = Number(row.days_left ?? 0);
    return {
      ok: true,
      data: {
        changed: false,
        duplicate: false,
        state,
        plan: String(row.plan ?? ""),
        failedAt: textOrNull(row.failed_at),
        graceEndsAt: textOrNull(row.grace_ends_at),
        restorePlan: textOrNull(row.restore_plan),
        daysLeft: Number.isFinite(days) ? Math.max(0, Math.floor(days)) : 0,
        readOnlyAt: textOrNull(row.read_only_at),
      },
    };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_DATA_FAILED") };
  }
}

export async function listPaymentGraceAccounts(
  admin: SupabaseClient,
): Promise<Result<PaymentGraceAccount[]>> {
  try {
    const { error: settleError } = await admin.rpc("settle_due_payment_grace");
    if (settleError) {
      return {
        ok: false,
        error: new AppError("CRM_DATA_FAILED", { detail: databaseErrorDetail(settleError) }),
      };
    }
    // Service role read for the admin System -> Payments grace list; only names, dates and plan state are returned.
    const { data, error } = await admin
      .from("tenants")
      .select("id, business_name, plan, payment_state, payment_failed_at, payment_grace_ends_at, payment_restore_plan")
      .in("payment_state", ["grace", "dropped"])
      .is("deleted_at", null)
      .order("payment_grace_ends_at", { ascending: true });
    if (error) {
      return {
        ok: false,
        error: new AppError("CRM_DATA_FAILED", { detail: databaseErrorDetail(error) }),
      };
    }
    return {
      ok: true,
      data: (data ?? []).map((raw) => {
        const row = record(raw);
        return {
          tenantId: String(row.id ?? ""),
          businessName: String(row.business_name ?? ""),
          plan: String(row.plan ?? "starter"),
          state: row.payment_state === "dropped" ? "dropped" : "grace",
          failedAt: textOrNull(row.payment_failed_at),
          graceEndsAt: textOrNull(row.payment_grace_ends_at),
          restorePlan: textOrNull(row.payment_restore_plan),
        };
      }),
    };
  } catch (cause) {
    return { ok: false, error: toAppError(cause, "CRM_DATA_FAILED") };
  }
}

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
