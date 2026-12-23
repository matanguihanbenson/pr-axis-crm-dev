import "server-only";

import type { PaymentKind, PaymentProviderId, PaymentWebhookEvent } from "./types";
import { paymongoProvider } from "./paymongo";
import { polarProvider } from "./polar";

export type CreateCheckoutInput = {
  orderId: string;
  reference?: string | null;
  tenantId: string;
  kind: PaymentKind;
  plan: string | null;
  moduleCode?: string | null;
  billing?: "once" | "month" | null;
  amountCents: number;
  currency: string;
  productName: string;
  successUrl: string;
  cancelUrl: string;
};

export type CreateCheckoutResult =
  | { ok: true; checkoutId: string; checkoutUrl: string }
  | {
      ok: false;
      reason: "not_configured" | "provider_error";
      status?: number | null;
      detail?: string | null;
    };

export type WebhookVerificationResult =
  | { ok: true; event: PaymentWebhookEvent }
  | {
      ok: false;
      reason:
        | "missing_secret"
        | "missing_signature"
        | "malformed_signature"
        | "signature_mismatch"
        | "stale_timestamp"
        | "invalid_payload";
    };

export type PaymentProvider = {
  id: PaymentProviderId;
  envKeys: readonly string[];
  missingEnvKeys(): string[];
  isConfigured(): boolean;
  createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult>;
  verifyWebhook(input: {
    rawBody: string;
    signature: string | null;
    webhookId?: string | null;
    webhookTimestamp?: string | null;
  }): WebhookVerificationResult;
};

const PROVIDERS: Record<PaymentProviderId, PaymentProvider> = {
  paymongo: paymongoProvider,
  polar: polarProvider,
};

/** The one lookup the app uses, so a second provider is a new file and one entry here. */
export function getPaymentProvider(id: PaymentProviderId = "paymongo"): PaymentProvider {
  return PROVIDERS[id];
}
