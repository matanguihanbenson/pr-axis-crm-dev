export type PaymentKind = "plan_upgrade" | "slot" | "module_purchase";
export type ModuleBilling = "once" | "month";
export type PaymentProviderId = "paymongo" | "polar";
export type PaymentOrderStatus = "pending" | "paid" | "failed";

export type PaymentMethodView = {
  id: PaymentProviderId;
  label: string;
  enabled: boolean;
  configured: boolean;
  available: boolean;
  missingLine: string | null;
};

export type PaymentOrder = {
  id: string;
  tenantId: string;
  userId: string;
  provider: PaymentProviderId;
  kind: PaymentKind;
  plan: string | null;
  moduleCode: string | null;
  billing: ModuleBilling | null;
  amountCents: number;
  currency: string;
  status: PaymentOrderStatus;
  checkoutId: string | null;
  checkoutUrl: string | null;
  paymentId: string | null;
  /** The short reference a person reads out or searches for. */
  reference: string | null;
  paidAt: string | null;
  failedAt: string | null;
  customerEmail: string | null;
  createdAt: string;
};

export type PaymentWebhookEvent =
  | {
      type: "paid";
      eventType: string;
      orderId: string;
      tenantId?: string | null;
      checkoutId: string | null;
      paymentId: string | null;
      amountCents: number;
      amountCandidates?: number[];
      currency: string;
      productId?: string | null;
      customerEmail?: string | null;
      metadataKind?: string | null;
      plan?: string | null;
      subscriptionId?: string | null;
      currentPeriodEnd?: string | null;
      customerId?: string | null;
      billing?: string | null;
      moduleCode?: string | null;
      occurredAt?: string | null;
    }
  | {
      type: "failed";
      eventType: string;
      orderId: string;
      checkoutId: string | null;
      paymentId: string | null;
      amountCents: number | null;
      currency: string | null;
    }
  | {
      type: "subscription_failed";
      eventType: string;
      tenantId: string | null;
      orderId: string | null;
      failedAt: string | null;
      resourceId?: string | null;
      customerId?: string | null;
      occurredAt?: string | null;
      amountCents?: number | null;
      currency?: string | null;
    }
  | {
      type: "subscription_paid";
      eventType: string;
      tenantId: string | null;
      orderId: string | null;
      resourceId?: string | null;
      customerId?: string | null;
      currentPeriodEnd?: string | null;
      occurredAt?: string | null;
    }
  | {
      type: "subscription_canceled";
      eventType: string;
      tenantId: string | null;
      orderId: string | null;
      resourceId: string | null;
      customerId?: string | null;
      currentPeriodEnd?: string | null;
      occurredAt: string | null;
    }
  | {
      type: "subscription_revoked";
      eventType: string;
      tenantId: string | null;
      orderId: string | null;
      resourceId: string | null;
      customerId?: string | null;
      currentPeriodEnd?: string | null;
      occurredAt: string | null;
    }
  | { type: "ignored"; eventType: string };
