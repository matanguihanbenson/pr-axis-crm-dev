"use server";

import { z } from "zod";
import { getClientSession } from "@/lib/auth/session";
import { startPaymentOrder } from "@/lib/db/payments";
import {
  readPaymentPlanChangePreview,
  schedulePaymentPlanDowngrade,
} from "@/lib/db/plan-change";
import { AppError, toAppError } from "@/lib/errors";
import { failAction, logHealthEvent } from "@/lib/errors/log";
import { guardAction } from "@/lib/http/action-guard";
import {
  readPaymentMethodViews,
  readPaymentMethodSwitches,
} from "@/lib/payments/methods";
import { openHostedCheckout } from "@/lib/payments/checkout";
import { planRank, type PaymentPlanChangePreview } from "@/lib/payments/plan-change";
import { getPaymentProvider } from "@/lib/payments/provider";
import type { PaymentMethodView, PaymentProviderId } from "@/lib/payments/types";
import { PAYMENT_COPY } from "@/lib/payments/words";
import { PLAN_LABEL } from "@/lib/plans";
import { getAdminSupabase } from "@/lib/supabase/admin";

export type StartPaymentResult = {
  error: string | null;
  checkoutUrl?: string;
};

export type PreviewPlanChangeResult = {
  error: string | null;
  preview?: PaymentPlanChangePreview;
};

export type SchedulePlanChangeResult = {
  error: string | null;
  effectiveAt?: string;
  confirmation?: string;
};

const startSchema = z.object({
  kind: z.enum(["plan_upgrade", "slot"]),
  plan: z.string().nullable().optional(),
  provider: z.enum(["paymongo", "polar"]).optional(),
});

const planChangeSchema = z.object({
  plan: z.enum(["starter", "crm_system", "full_automate"]),
  provider: z.enum(["paymongo", "polar"]).optional(),
});

function planPriceMissing(error: AppError): string | null {
  if (error.detail.reason !== "price_missing") return null;
  const key = String(error.detail.key ?? "");
  if (key === "plan_price_crm_system_php" || key === "plan_price_crm_system") {
    return PAYMENT_COPY.planPriceNotSet("crm_system");
  }
  if (key === "plan_price_full_automate_php" || key === "plan_price_full_automate") {
    return PAYMENT_COPY.planPriceNotSet("full_automate");
  }
  return PAYMENT_COPY.slotPriceNotSet;
}

function noMethodLine(views: PaymentMethodView[]): string {
  const enabledMissing = views.find((view) => view.enabled && view.missingLine);
  if (enabledMissing?.missingLine) return enabledMissing.missingLine;
  return PAYMENT_COPY.noMethod;
}

function chooseProvider(
  requested: PaymentProviderId | undefined,
  views: PaymentMethodView[],
  switches: Record<PaymentProviderId, boolean>,
): { ok: true; provider: PaymentProviderId } | { ok: false; error: string } {
  if (requested) {
    if (!switches[requested]) {
      return { ok: false, error: PAYMENT_COPY.methodUnavailable };
    }
    const view = views.find((item) => item.id === requested);
    if (!view?.configured) {
      return { ok: false, error: view?.missingLine ?? PAYMENT_COPY.noMethod };
    }
    return { ok: true, provider: requested };
  }

  const available = views.find((view) => view.available);
  if (available) return { ok: true, provider: available.id };
  return { ok: false, error: noMethodLine(views) };
}

/**
 * Start hosted checkout for one plan upgrade or one extra business slot.
 * The browser sends only what to buy and which enabled method to use. The
 * order amount comes from system_settings inside the database, and the secret
 * key stays on the server. A disabled method is refused even when a request is
 * crafted by hand.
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

    const parsed = startSchema.safeParse(input ?? {});
    if (!parsed.success) {
      return { error: PAYMENT_COPY.choose };
    }

    const [views, switches] = await Promise.all([
      readPaymentMethodViews(),
      readPaymentMethodSwitches(),
    ]);
    const selected = chooseProvider(parsed.data.provider, views, switches);
    if (!selected.ok) return { error: selected.error };

    const providerId = selected.provider;
    const provider = getPaymentProvider(providerId);
    if (!provider.isConfigured()) {
      return { error: PAYMENT_COPY.methodUnavailable };
    }

    const kind = parsed.data.kind;
    const plan = kind === "plan_upgrade" ? (parsed.data.plan ?? null) : null;
    if (
      kind === "plan_upgrade" &&
      (plan !== "crm_system" && plan !== "full_automate") ||
      (kind === "plan_upgrade" && planRank(plan) <= planRank(session.data.tenant.plan))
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
          provider: providerId,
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

        const opened = await openHostedCheckout(admin, {
          order,
          tenantId: session.data.tenant.id,
          productName,
          appUrl,
        });
        if (!opened.ok) {
          return { error: PAYMENT_COPY.startFailed };
        }
        return { error: null, checkoutUrl: opened.checkoutUrl };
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

/**
 * Read the real confirmation copy for a plan move. This only reads the plan,
 * the paid-period end and system_settings prices; it charges and changes
 * nothing. The screen shows this text before the owner confirms.
 */
export async function previewPlanChangeAction(input: unknown): Promise<PreviewPlanChangeResult> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (session.data.role !== "client_admin") return { error: PAYMENT_COPY.onlyOwner };

    const parsed = planChangeSchema.safeParse(input ?? {});
    if (!parsed.success) return { error: PAYMENT_COPY.choose };

    const preview = await readPaymentPlanChangePreview({
      tenantId,
      targetPlan: parsed.data.plan,
      provider: parsed.data.provider,
    });
    if (!preview.ok) {
      const reason = String(preview.error.detail.reason ?? "");
      if (reason === "price_missing") {
        return { error: PAYMENT_COPY.planPriceNotSet(parsed.data.plan) };
      }
      if (reason === "same_plan") return { error: PAYMENT_COPY.samePlan };
      if (reason === "not_upgrade" || reason === "not_downgrade") {
        return { error: PAYMENT_COPY.notChange };
      }
      throw preview.error;
    }
    return { error: null, preview: preview.data };
  } catch (cause) {
    const error = toAppError(cause, "CRM_DATA_FAILED");
    return {
      error: await failAction(error, { tenantId, module: "payments" }, PAYMENT_COPY.startFailed),
    };
  }
}

/**
 * Schedule a down-plan move for the end of the paid period. It refuses an
 * upgrade, keeps the current plan until that date, and starts no checkout or
 * charge. The browser calls this only after the owner confirms the shown copy.
 */
export async function schedulePlanChangeAction(input: unknown): Promise<SchedulePlanChangeResult> {
  let tenantId: string | null = null;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (session.data.role !== "client_admin") return { error: PAYMENT_COPY.onlyOwner };

    const parsed = planChangeSchema.safeParse(input ?? {});
    if (!parsed.success) return { error: PAYMENT_COPY.choose };

    const guardKey = session.data.userId;
    const guarded = await guardAction(
      {
        scope: "payments-plan-schedule",
        key: guardKey,
        limit: 20,
        windowMs: 60_000,
        maxBytes: 2 * 1024,
        payload: input ?? null,
        timeoutMs: 15_000,
      },
      async (): Promise<SchedulePlanChangeResult> => {
        const admin = getAdminSupabase();
        if (!admin) return { error: PAYMENT_COPY.startFailed };
        const preview = await readPaymentPlanChangePreview({
          tenantId: tenantId as string,
          targetPlan: parsed.data.plan,
          provider: parsed.data.provider,
        });
        if (!preview.ok) {
          const reason = String(preview.error.detail.reason ?? "");
          if (reason === "price_missing") {
            return { error: PAYMENT_COPY.planPriceNotSet(parsed.data.plan) };
          }
          if (reason === "same_plan") return { error: PAYMENT_COPY.samePlan };
          return { error: PAYMENT_COPY.notChange };
        }
        if (preview.data.direction !== "down") {
          return { error: PAYMENT_COPY.notDowngrade };
        }
        const scheduled = await schedulePaymentPlanDowngrade(admin, {
          tenantId: tenantId as string,
          plan: parsed.data.plan,
        });
        if (!scheduled.ok) {
          const reason = String(scheduled.error.detail.reason ?? "");
          if (reason === "not_downgrade") return { error: PAYMENT_COPY.notDowngrade };
          if (reason === "invalid_plan") return { error: PAYMENT_COPY.choose };
          throw scheduled.error;
        }
        return {
          error: null,
          effectiveAt: scheduled.data.effectiveAt,
          confirmation: preview.data.confirmation,
        };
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
    const error = toAppError(cause, "CRM_DATA_FAILED");
    return {
      error: await failAction(error, { tenantId, module: "payments" }, PAYMENT_COPY.startFailed),
    };
  }
}
