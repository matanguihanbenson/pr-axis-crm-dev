import type { Opportunity } from "@/lib/db/types";

export type OpportunityValueInput = {
  amount: number | null;
  currency: string | null;
  rate?: number | null;
  rateSource?: string | null;
};

type ValueFields = Pick<
  Opportunity,
  | "value_amount"
  | "value_currency_code"
  | "value_original_amount"
  | "value_original_currency"
  | "value_exchange_rate"
  | "value_rate_source"
  | "value_converted_at"
>;

const EMPTY: ValueFields = {
  value_amount: null,
  value_currency_code: null,
  value_original_amount: null,
  value_original_currency: null,
  value_exchange_rate: null,
  value_rate_source: null,
  value_converted_at: null,
};

function round(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * A card's amount is converted once, when it is saved. The tenant's currency is
 * the only currency the board totals, so an amount in another currency keeps
 * its original figures and stays out of the totals until a rate is confirmed.
 */
export function valueFields(
  input: OpportunityValueInput,
  tenantCurrency: string | null,
): ValueFields {
  const amount = input.amount != null && Number.isFinite(input.amount) ? input.amount : null;
  const currency = input.currency?.trim().toUpperCase() || null;

  if (amount === null || amount < 0 || !currency) return EMPTY;

  const original: ValueFields = {
    ...EMPTY,
    value_original_amount: amount,
    value_original_currency: currency,
  };

  if (!tenantCurrency) return original;

  if (currency === tenantCurrency) {
    return {
      ...original,
      value_amount: amount,
      value_currency_code: tenantCurrency,
      value_exchange_rate: 1,
      value_rate_source: "tenant currency",
      value_converted_at: new Date().toISOString(),
    };
  }

  const rate = input.rate != null && Number.isFinite(input.rate) && input.rate > 0 ? input.rate : null;
  if (rate === null) return original;

  return {
    ...original,
    value_amount: round(amount * rate),
    value_currency_code: tenantCurrency,
    value_exchange_rate: rate,
    value_rate_source: input.rateSource?.trim() || "manual",
    value_converted_at: new Date().toISOString(),
  };
}

export function needsConversion(value: Pick<ValueFields, "value_original_amount" | "value_amount">) {
  return value.value_original_amount !== null && value.value_amount === null;
}
