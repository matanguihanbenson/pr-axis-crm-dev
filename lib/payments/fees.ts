import "server-only";

import { getSystemSetting } from "@/lib/db/systemSettings";

/**
 * Server-owned card fee rates. A rate has one percent value and one fixed fee
 * per charge, per currency, all stored in system_settings. Nothing here has a
 * default: a missing or invalid setting returns null so the reports page keeps
 * saying "Not tracked yet".
 */

export const PAYMENT_FEE_CURRENCIES = ["PHP", "USD"] as const;
export type PaymentFeeCurrency = (typeof PAYMENT_FEE_CURRENCIES)[number];

export const PAYMENT_FEE_KEYS = {
  USD: {
    percent: "payment_fee_percent_usd",
    fixed: "payment_fee_fixed_usd",
  },
  PHP: {
    percent: "payment_fee_percent_php",
    fixed: "payment_fee_fixed_php",
  },
} as const satisfies Record<PaymentFeeCurrency, { percent: string; fixed: string }>;

export type PaymentFeeRate = {
  currency: PaymentFeeCurrency;
  percent: number | null;
  fixedCents: number | null;
  available: boolean;
  percentKey: string;
  fixedKey: string;
};

function parsePercent(raw: string | null): number | null {
  const value = raw?.trim() ?? "";
  if (!/^\d+(\.\d+)?$/.test(value)) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) return null;
  return parsed;
}

function parseFixedCents(raw: string | null): number | null {
  const value = raw?.trim() ?? "";
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) return null;
  return parsed;
}

export async function readPaymentFeeRate(
  currency: PaymentFeeCurrency,
): Promise<PaymentFeeRate> {
  const keys = PAYMENT_FEE_KEYS[currency];
  const [percentRaw, fixedRaw] = await Promise.all([
    getSystemSetting(keys.percent),
    getSystemSetting(keys.fixed),
  ]);
  const percent = parsePercent(percentRaw);
  const fixedCents = parseFixedCents(fixedRaw);
  return {
    currency,
    percent,
    fixedCents,
    available: percent !== null && fixedCents !== null,
    percentKey: keys.percent,
    fixedKey: keys.fixed,
  };
}

export async function readPaymentFeeRates(): Promise<
  Record<PaymentFeeCurrency, PaymentFeeRate>
> {
  const [PHP, USD] = await Promise.all([
    readPaymentFeeRate("PHP"),
    readPaymentFeeRate("USD"),
  ]);
  return { PHP, USD };
}

/** A fee is the percent of the charge plus the fixed fee, rounded to cents. */
export function paymentFeeCents(
  amountCents: number,
  rate: PaymentFeeRate | null | undefined,
): number | null {
  if (!rate?.available || rate.percent === null || rate.fixedCents === null) return null;
  if (!Number.isFinite(amountCents) || amountCents < 0) return null;
  return Math.round((amountCents * rate.percent) / 100) + rate.fixedCents;
}

export function moneyKeptCents(
  amountCents: number,
  rate: PaymentFeeRate | null | undefined,
): number | null {
  const fee = paymentFeeCents(amountCents, rate);
  if (fee === null) return null;
  return Math.max(0, Math.round(amountCents) - fee);
}

/**
 * Pick the saved rate for the amount's own currency. A peso amount never uses
 * the dollar rate, and an unknown currency has no rate.
 */
export function paymentFeeRateForCurrency(
  currency: string,
  rates: Record<PaymentFeeCurrency, PaymentFeeRate>,
): PaymentFeeRate | null {
  const code = currency.trim().toUpperCase();
  if (code === "PHP") return rates.PHP;
  if (code === "USD") return rates.USD;
  return null;
}

export type CurrencyFeeSummary = {
  currency: string;
  paidCents: number;
  feeCents: number | null;
  keptCents: number | null;
};

/**
 * Sum the fee per paid order in its own currency. The fixed fee applies once
 * per order, so each order is priced before the sums are added. When a
 * currency has no saved rate, its fee and kept sums stay null.
 */
export function summarizePaymentFees(
  orders: Array<{ currency: string; amountCents: number }>,
  rates: Record<PaymentFeeCurrency, PaymentFeeRate>,
): Record<string, CurrencyFeeSummary> {
  const out: Record<string, CurrencyFeeSummary> = {};
  for (const order of orders) {
    const currency = order.currency.trim().toUpperCase();
    if (!currency) continue;
    if (!Number.isFinite(order.amountCents) || order.amountCents < 0) continue;
    const entry = out[currency] ?? {
      currency,
      paidCents: 0,
      feeCents: 0,
      keptCents: 0,
    };
    entry.paidCents += Math.round(order.amountCents);
    if (entry.feeCents !== null && entry.keptCents !== null) {
      const rate = paymentFeeRateForCurrency(currency, rates);
      const fee = paymentFeeCents(order.amountCents, rate);
      if (fee === null) {
        entry.feeCents = null;
        entry.keptCents = null;
      } else {
        entry.feeCents += fee;
        entry.keptCents += Math.max(0, Math.round(order.amountCents) - fee);
      }
    }
    out[currency] = entry;
  }
  return out;
}
