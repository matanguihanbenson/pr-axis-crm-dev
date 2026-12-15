"use server";

import { z } from "zod";
import { getClientSession } from "@/lib/auth/session";
import { attachPaymentCheckout, failPaymentOrder, startPaymentOrder } from "@/lib/db/payments";
import { AppError, toAppError } from "@/lib/errors";
import { failAction, logHealthEvent } from "@/lib/errors/log";
import { guardAction } from "@/lib/http/action-guard";
import { getPaymentProvider } from "@/lib/payments/provider";
import { PAYMENT_COPY } from "@/lib/payments/words";
import { PLAN_LABEL } from "@/lib/plans";
import { getAdminSupabase } from "@/lib/supabase/admin";

export type StartPaymentResult = {
  error: string | null;
  checkoutUrl?: string;
};

const startSchema = z.object({
  kind: z.enum(["plan_upgrade", "slot"]),
  plan: z.string().nullable().optional(),
});

function planPriceMissing(error: AppError): string | null {
  if (error.detail.reason !== "price_missing") return null;
  const key = String(error.detail.key ?? "");
  if (key === "plan_price_crm_system_php") {
    return PAYMENT_COPY.planPriceNotSet("crm_system");
  }
  if (key === "plan_price_full_automate_php") {
    return PAYMENT_COPY.planPriceNotSet("full_automate");
  }
  return PAYMENT_COPY.slotPriceNotSet;
}

/**
 * Start hosted checkout for one plan upgrade or one extra business slot.
 * The browser sends only what to buy. The order amount comes from
 * system_settings inside the database, and the secret key stays on the server.
 */
export async function startPaymentAction(input: unknown): Promise<StartPaymentResult> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (session.data.role !== "client_admin") {
      return { error: PAYMENT_COPY.onlyOwner };
    }

    const provider = getPaymentProvider("paymongo");
    if (!provider.isConfigured()) {
      return { error: PAYMENT_COPY.notSetUp };
    }

    const parsed = startSchema.safeParse(input ?? {});
    if (!parsed.success) {
      return { error: PAYMENT_COPY.choose };
    }

    const kind = parsed.data.kind;
    const plan = kind === "plan_upgrade" ? (parsed.data.plan ?? null) : null;
    if (
      kind === "plan_upgrade" &&
      plan !== "crm_system" &&
      plan !== "full_automate"
    ) {
      return { error: PAYMENT_COPY.notUpgrade };
    }

    const userId = session.data.userId;
    const guarded = await guardAction(
      {
        scope: "payments-checkout",
        key: userId,
        limit: 20,
        windowMs: 60_000,
        maxBytes: 2 * 1024,
        payload: input ?? null,
        timeoutMs: 20_000,
      },
      async (): Promise<StartPaymentResult> => {
        const admin = getAdminSupabase();
        if (!admin) {
          const error = new AppError("CRM_CONFIG_MISSING", {
            detail: { stage: "checkout-start", missing: ["SUPABASE_SERVICE_ROLE_KEY"] },
            module: "payments",
          });
          await logHealthEvent(admin, error, { tenantId, module: "payments" });
          return { error: PAYMENT_COPY.startFailed };
        }

        const started = await startPaymentOrder(admin, {
          tenantId: session.data.tenant.id,
          userId,
          kind,
          plan,
        });
        if (!started.ok) {
          const priceLine = planPriceMissing(started.error);
          if (priceLine) return { error: priceLine };
          if (started.error.detail.reason === "not_upgrade") {
            return { error: PAYMENT_COPY.notUpgrade };
          }
          if (started.error.code === "CRM_UNAUTHORIZED") {
            return { error: PAYMENT_COPY.onlyOwner };
          }
          throw started.error;
        }

        const { order, reused } = started.data;
        if (reused && order.checkoutUrl) {
          return { error: null, checkoutUrl: order.checkoutUrl };
        }

        const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") ?? "";
        if (!appUrl) {
          const error = new AppError("CRM_CONFIG_MISSING", {
            detail: { stage: "checkout-start", missing: ["NEXT_PUBLIC_APP_URL"] },
            module: "payments",
          });
          await logHealthEvent(admin, error, { tenantId, module: "payments" });
          return { error: PAYMENT_COPY.startFailed };
        }

        const productName =
          order.kind === "plan_upgrade" && order.plan
            ? `Plan upgrade to ${PLAN_LABEL[order.plan as "crm_system" | "full_automate"]}`
            : "Extra business slot";

        const checkout = await provider.createCheckout({
          orderId: order.id,
          tenantId: order.tenantId,
          kind: order.kind,
          plan: order.plan,
          amountCents: order.amountCents,
          currency: order.currency,
          productName,
          successUrl: `${appUrl}/settings/plan/return?order=${order.id}`,
          cancelUrl: `${appUrl}/settings/plan`,
        });
        if (!checkout.ok) {
          await failPaymentOrder(admin, order.id);
          const error = new AppError("CRM_PAYMENT_START_FAILED", {
            detail: {
              stage: "checkout-create",
              orderId: order.id,
              provider: provider.id,
              reason: checkout.reason,
              status: checkout.status ?? null,
              providerDetail: checkout.detail ?? null,
            },
            module: "payments",
          });
          await logHealthEvent(admin, error, { tenantId, module: "payments" });
          return { error: PAYMENT_COPY.startFailed };
        }

        const attached = await attachPaymentCheckout(admin, {
          orderId: order.id,
          tenantId: order.tenantId,
          checkoutId: checkout.checkoutId,
          checkoutUrl: checkout.checkoutUrl,
        });
        if (!attached.ok) {
          await failPaymentOrder(admin, order.id);
          await logHealthEvent(admin, attached.error, { tenantId, module: "payments" });
          return { error: PAYMENT_COPY.startFailed };
        }

        return { error: null, checkoutUrl: checkout.checkoutUrl };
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
