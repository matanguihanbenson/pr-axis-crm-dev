import "server-only";

import { getSystemSetting } from "@/lib/db/systemSettings";
import { getPaymentProvider } from "./provider";
import type { PaymentMethodView, PaymentProviderId } from "./types";
import { PAYMENT_COPY } from "./words";

/** The two runtime switches. Values live in system_settings, never in code. */
export const PAYMENT_METHOD_KEYS: Record<PaymentProviderId, string> = {
  paymongo: "payment_method_paymongo_enabled",
  polar: "payment_method_polar_enabled",
};

/** Polar starts on; PayMongo starts off until a registered business and live keys exist. */
export const PAYMENT_METHOD_DEFAULTS: Record<PaymentProviderId, boolean> = {
  paymongo: false,
  polar: true,
};

export const PAYMENT_METHOD_LABELS: Record<PaymentProviderId, string> = {
  paymongo: "PayMongo",
  polar: "Polar",
};

/** One plain line per method for the admin switch screen. */
export const PAYMENT_METHOD_LINES: Record<PaymentProviderId, string> = {
  paymongo: "PayMongo needs live keys from a registered business.",
  polar:
    "Polar needs POLAR_ACCESS_TOKEN, POLAR_WEBHOOK_SECRET and POLAR_SANDBOX set to true for sandbox or false for live.",
};

export const PAYMENT_METHOD_ORDER: readonly PaymentProviderId[] = ["polar", "paymongo"] as const;

function parseSwitch(raw: string | null, fallback: boolean): boolean {
  if (raw === null) return fallback;
  const value = raw.trim().toLowerCase();
  if (value === "true") return true;
  if (value === "false") return false;
  return fallback;
}

export async function readPaymentMethodEnabled(id: PaymentProviderId): Promise<boolean> {
  const raw = await getSystemSetting(PAYMENT_METHOD_KEYS[id]);
  return parseSwitch(raw, PAYMENT_METHOD_DEFAULTS[id]);
}

export async function readPaymentMethodSwitches(): Promise<Record<PaymentProviderId, boolean>> {
  const [paymongo, polar] = await Promise.all([
    readPaymentMethodEnabled("paymongo"),
    readPaymentMethodEnabled("polar"),
  ]);
  return { paymongo, polar };
}

export function paymentMethodMissingLine(id: PaymentProviderId): string {
  if (id === "polar") {
    return "Polar is not set up yet. Add POLAR_ACCESS_TOKEN, POLAR_WEBHOOK_SECRET and POLAR_SANDBOX to .env, then restart the app.";
  }
  return PAYMENT_COPY.notSetUp;
}

export function paymentMethodView(
  id: PaymentProviderId,
  enabled: boolean,
): PaymentMethodView {
  const provider = getPaymentProvider(id);
  const configured = provider.isConfigured();
  return {
    id,
    label: PAYMENT_METHOD_LABELS[id],
    enabled,
    configured,
    available: enabled && configured,
    missingLine: enabled && !configured ? paymentMethodMissingLine(id) : null,
  };
}

export async function readPaymentMethodViews(): Promise<PaymentMethodView[]> {
  const switches = await readPaymentMethodSwitches();
  return PAYMENT_METHOD_ORDER.map((id) => paymentMethodView(id, switches[id]));
}
