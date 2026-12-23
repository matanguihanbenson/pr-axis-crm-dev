import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { attachPaymentCheckout, failPaymentOrder } from "@/lib/db/payments";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import type { PaymentOrder } from "./types";
import { getPaymentProvider } from "./provider";

/**
 * Open one hosted checkout for a pending order through the shared provider
 * layer, attach its link, and mark the order failed when the provider refuses.
 * The caller decides what to tell the client; nothing here grants an order.
 */
export async function openHostedCheckout(
  admin: SupabaseClient,
  input: {
    order: PaymentOrder;
    tenantId: string;
    productName: string;
    appUrl: string;
  },
): Promise<{ ok: true; checkoutUrl: string } | { ok: false }> {
  const provider = getPaymentProvider(input.order.provider);
  const { order, tenantId } = input;
  const checkout = await provider.createCheckout({
    orderId: order.id,
    reference: order.reference,
    tenantId: order.tenantId,
    kind: order.kind,
    plan: order.plan,
    moduleCode: order.moduleCode,
    billing: order.billing,
    amountCents: order.amountCents,
    currency: order.currency,
    productName: input.productName,
    successUrl: `${input.appUrl}/settings/plan/return?order=${order.id}`,
    cancelUrl: `${input.appUrl}/settings/plan`,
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
    return { ok: false };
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
    return { ok: false };
  }
  return { ok: true, checkoutUrl: checkout.checkoutUrl };
}
