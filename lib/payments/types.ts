export type PaymentKind = "plan_upgrade" | "slot";
export type PaymentProviderId = "paymongo";
export type PaymentOrderStatus = "pending" | "paid" | "failed";

export type PaymentOrder = {
  id: string;
  tenantId: string;
  userId: string;
  provider: PaymentProviderId;
  kind: PaymentKind;
  plan: string | null;
  amountCents: number;
  currency: string;
  status: PaymentOrderStatus;
  checkoutId: string | null;
  checkoutUrl: string | null;
  paymentId: string | null;
  paidAt: string | null;
  failedAt: string | null;
  createdAt: string;
};

export type PaymentWebhookEvent =
  | {
      type: "paid";
      eventType: string;
      orderId: string;
      checkoutId: string | null;
      paymentId: string | null;
      amountCents: number;
      currency: string;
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
  | { type: "ignored"; eventType: string };
