import "server-only";

import { getSystemSetting } from "@/lib/db/systemSettings";
import type { PaymentCatalog } from "./words";

const KEYS = {
  slotOnce: "business_slot_price",
  slotMonthly: "business_slot_monthly",
  slotOncePhp: "business_slot_price_php",
  slotMonthlyPhp: "business_slot_monthly_php",
  planStarter: "plan_price_starter",
  planStarterPhp: "plan_price_starter_php",
  planCrm: "plan_price_crm_system",
  planCrmPhp: "plan_price_crm_system_php",
  planFull: "plan_price_full_automate",
  planFullPhp: "plan_price_full_automate_php",
  limitStarter: "business_limit_starter",
  limitCrm: "business_limit_crm_system",
  limitFull: "business_limit_full_automate",
  seatsStarter: "staff_seat_limit_starter",
  seatsCrm: "staff_seat_limit_crm_system",
  seatsFull: "staff_seat_limit_full_automate",
} as const;

function parseNonNegative(raw: string | null): number | null {
  if (raw === null) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) ? value : null;
}

function parsePositive(raw: string | null): number | null {
  const value = parseNonNegative(raw);
  return value !== null && value > 0 ? value : null;
}

/** Every price and limit on the pay screen comes from system_settings at read time. */
export async function readPaymentCatalog(): Promise<PaymentCatalog> {
  const names = Object.values(KEYS);
  const values = await Promise.all(names.map((key) => getSystemSetting(key)));
  const settings = new Map(names.map((key, index) => [key, values[index] ?? null]));

  return {
    slotOnceCents: parsePositive(settings.get(KEYS.slotOnce) ?? null),
    slotMonthlyCents: parsePositive(settings.get(KEYS.slotMonthly) ?? null),
    slotOncePhpCentavos: parsePositive(settings.get(KEYS.slotOncePhp) ?? null),
    slotMonthlyPhpCentavos: parsePositive(settings.get(KEYS.slotMonthlyPhp) ?? null),
    plans: {
      starter: {
        limit: parseNonNegative(settings.get(KEYS.limitStarter) ?? null),
        staffLimit: parseNonNegative(settings.get(KEYS.seatsStarter) ?? null),
        priceCents: parseNonNegative(settings.get(KEYS.planStarter) ?? null),
        pricePhpCentavos: parseNonNegative(settings.get(KEYS.planStarterPhp) ?? null),
      },
      crm_system: {
        limit: parseNonNegative(settings.get(KEYS.limitCrm) ?? null),
        staffLimit: parseNonNegative(settings.get(KEYS.seatsCrm) ?? null),
        priceCents: parsePositive(settings.get(KEYS.planCrm) ?? null),
        pricePhpCentavos: parsePositive(settings.get(KEYS.planCrmPhp) ?? null),
      },
      full_automate: {
        limit: parseNonNegative(settings.get(KEYS.limitFull) ?? null),
        staffLimit: parseNonNegative(settings.get(KEYS.seatsFull) ?? null),
        priceCents: parsePositive(settings.get(KEYS.planFull) ?? null),
        pricePhpCentavos: parsePositive(settings.get(KEYS.planFullPhp) ?? null),
      },
    },
  };
}
