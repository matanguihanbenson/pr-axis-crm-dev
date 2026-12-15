"use server";

import { z } from "zod";
import { getClientSession } from "@/lib/auth/session";
import { planFeatureRefusal } from "@/lib/db/limits";
import { hasModule, readModuleProduct } from "@/lib/db/module-store";
import { startPaymentOrder } from "@/lib/db/payments";
import { AppError, toAppError } from "@/lib/errors";
import { failAction, logHealthEvent } from "@/lib/errors/log";
import { guardAction } from "@/lib/http/action-guard";
import { openHostedCheckout } from "@/lib/payments/checkout";
import {
  paymentMethodMissingLine,
  readPaymentMethodSwitches,
} from "@/lib/payments/methods";
import {
  MODULE_STORE_COPY,
  type ModuleBilling,
  type ModuleProduct,
} from "@/lib/payments/module-store";
import { getPaymentProvider } from "@/lib/payments/provider";
import { PAYMENT_COPY } from "@/lib/payments/words";
import { getAdminSupabase } from "@/lib/supabase/admin";

export type PurchaseModuleResult = {
  error: string | null;
  checkoutUrl?: string;
  billing?: ModuleBilling;
};

const moduleCodeSchema = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^[a-z0-9_]+$/);

function chooseBilling(
  product: ModuleProduct,
  requested: ModuleBilling | null,
): { ok: true; billing: ModuleBilling } | { ok: false; error: string } {
  const billing: ModuleBilling =
    requested ??
    (product.neverOneTime
      ? "month"
      : product.priceOnceCents !== null
        ? "once"
        : "month");

  if (billing === "once" && product.neverOneTime) {
    return { ok: false, error: MODULE_STORE_COPY.runningCostOneTime };
  }
  if (billing === "once" && product.priceOnceCents === null) {
    return { ok: false, error: product.priceMonthlyCents !== null ? MODULE_STORE_COPY.monthlyOnly : MODULE_STORE_COPY.notSellable };
  }
  if (billing === "month" && product.priceMonthlyCents === null) {
    return { ok: false, error: MODULE_STORE_COPY.notSellable };
  }
  return { ok: true, billing };
}

/**
 * Start hosted checkout for one paid module. The browser sends only the module
 * code and, when it chooses a monthly option, the billing choice. The product,
 * price and plan gate are checked on the server, and this action grants
 * nothing: only the signed paid webhook writes the entitlement row.
 */
export async function purchaseModule(
  moduleCode: string,
  billing?: ModuleBilling | null,
): Promise<PurchaseModuleResult> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    const activeTenantId = session.data.tenant.id;
    tenantId = activeTenantId;
    if (session.data.role !== "client_admin") {
      return { error: PAYMENT_COPY.onlyOwner };
    }

    const parsedCode = moduleCodeSchema.safeParse(moduleCode);
    if (!parsedCode.success) {
      return { error: MODULE_STORE_COPY.productMissing };
    }
    const requestedBilling: ModuleBilling | null =
      billing === "once" || billing === "month" ? billing : null;
    if (billing !== undefined && billing !== null && requestedBilling === null) {
      return { error: MODULE_STORE_COPY.notSellable };
    }

    const switches = await readPaymentMethodSwitches();
    if (!switches.polar) {
      return { error: PAYMENT_COPY.methodUnavailable };
    }
    const polar = getPaymentProvider("polar");
    if (!polar.isConfigured()) {
      return { error: paymentMethodMissingLine("polar") };
    }

    const productRead = await readModuleProduct(parsedCode.data);
    if (!productRead.ok || !productRead.data || !productRead.data.active) {
      return { error: MODULE_STORE_COPY.productMissing };
    }
    const product = productRead.data;
    const choice = chooseBilling(product, requestedBilling);
    if (!choice.ok) return { error: choice.error };

    const userId = session.data.userId;
    const guarded = await guardAction(
      {
        scope: "payments-checkout",
        key: userId,
        limit: 20,
        windowMs: 60_000,
        maxBytes: 2 * 1024,
        payload: { moduleCode: product.code, billing: choice.billing },
        timeoutMs: 20_000,
      },
      async (): Promise<PurchaseModuleResult> => {
        const admin = getAdminSupabase();
        if (!admin) {
          const error = new AppError("CRM_CONFIG_MISSING", {
            detail: { stage: "module-checkout-start", missing: ["SUPABASE_SERVICE_ROLE_KEY"] },
            module: "payments",
          });
          await logHealthEvent(admin, error, { tenantId: activeTenantId, module: "payments" });
          return { error: PAYMENT_COPY.startFailed };
        }

        const refused = await planFeatureRefusal(admin, activeTenantId, "store");
        if (refused) return { error: refused };
        if (await hasModule(activeTenantId, product.code)) {
          return { error: MODULE_STORE_COPY.alreadyOwned };
        }

        const started = await startPaymentOrder(admin, {
          tenantId: activeTenantId,
          userId,
          provider: "polar",
          kind: "module_purchase",
          plan: null,
          moduleCode: product.code,
          billing: choice.billing,
        });
        if (!started.ok) {
          const reason = String(started.error.detail.reason ?? "");
          if (reason === "module_one_time_refused") {
            return { error: MODULE_STORE_COPY.runningCostOneTime };
          }
          if (reason === "module_already_owned") {
            return { error: MODULE_STORE_COPY.alreadyOwned };
          }
          if (reason === "module_not_sellable" || reason === "module_price_missing") {
            return { error: MODULE_STORE_COPY.notSellable };
          }
          if (started.error.code === "CRM_UNAUTHORIZED") {
            return { error: PAYMENT_COPY.onlyOwner };
          }
          throw started.error;
        }

        const { order, reused } = started.data;
        if (reused && order.checkoutUrl) {
          return { error: null, checkoutUrl: order.checkoutUrl, billing: choice.billing };
        }

        const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") ?? "";
        if (!appUrl) {
          const error = new AppError("CRM_CONFIG_MISSING", {
            detail: { stage: "module-checkout-start", missing: ["NEXT_PUBLIC_APP_URL"] },
            module: "payments",
          });
          await logHealthEvent(admin, error, { tenantId: activeTenantId, module: "payments" });
          return { error: PAYMENT_COPY.startFailed };
        }

        const opened = await openHostedCheckout(admin, {
          order,
          tenantId: activeTenantId,
          productName: `Module: ${product.name}`,
          appUrl,
        });
        if (!opened.ok) return { error: PAYMENT_COPY.startFailed };
        return { error: null, checkoutUrl: opened.checkoutUrl, billing: choice.billing };
      },
    );

    if (!guarded.ok) {
      return {
        error:
          guarded.refusal.reason === "rate_limited"
            ? PAYMENT_COPY.rateRefusal
            : guarded.refusal.message,
      };
    }
    return guarded.value;
  } catch (cause) {
    const error = toAppError(cause, "CRM_PAYMENT_START_FAILED");
    return {
      error: await failAction(
        error,
        { tenantId, module: "payments" },
        PAYMENT_COPY.startFailed,
      ),
    };
  }
}
