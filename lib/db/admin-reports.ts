import "server-only";

import { getServerSupabase } from "@/lib/supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readPaymentCatalog } from "@/lib/payments/prices";
import { readPaymentFeeRates, summarizePaymentFees, type CurrencyFeeSummary } from "@/lib/payments/fees";
import { AppError } from "@/lib/errors";
import {
  adminReportRange,
  computeChurnMonths,
  type AdminReportData,
  type AdminReportMonthChurn,
  type AdminReportPaidOrder,
  type AdminReportPeriodTotals,
  type AdminReportPlanPrices,
  type AdminReportRangeKey,
  type AdminReportTotals,
  type AdminReportUpgrade,
} from "@/lib/reports/admin-reports";
import { query, type Result } from "./result";

type RawPeriod = {
  paid?: unknown;
  paid_orders?: unknown;
  slots_bought?: unknown;
  slots_paid?: unknown;
  upgrades?: unknown;
  failed_count?: unknown;
  failed?: unknown;
};

type RawTotals = {
  plans?: unknown;
  active_slots?: unknown;
  period?: RawPeriod;
  previous?: RawPeriod;
  months?: unknown;
};

function amountMap(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, number> = {};
  for (const [currency, rawAmount] of Object.entries(value as Record<string, unknown>)) {
    const amount = Number(rawAmount);
    if (Number.isFinite(amount)) out[currency.toUpperCase()] = amount;
  }
  return out;
}

function count(value: unknown): number {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? Math.floor(amount) : 0;
}

function upgrades(value: unknown): AdminReportUpgrade[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const row = entry as Record<string, unknown>;
    const paidAt = typeof row.paid_at === "string" ? row.paid_at : null;
    if (!paidAt) return [];
    return [{ plan: typeof row.plan === "string" ? row.plan : null, paidAt }];
  });
}

function paidOrders(value: unknown): AdminReportPaidOrder[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const row = entry as Record<string, unknown>;
    const currency = typeof row.currency === "string" ? row.currency.toUpperCase() : "";
    const amountCents = Number(row.amount_cents);
    if (!currency || !Number.isFinite(amountCents) || amountCents < 0) return [];
    return [{ currency, amountCents: Math.round(amountCents) }];
  });
}

function normalizePeriod(raw: RawPeriod | undefined): AdminReportPeriodTotals {
  return {
    paid: amountMap(raw?.paid),
    paidOrders: paidOrders(raw?.paid_orders),
    slotsBought: count(raw?.slots_bought),
    slotsPaid: amountMap(raw?.slots_paid),
    upgrades: upgrades(raw?.upgrades),
    failedCount: count(raw?.failed_count),
    failed: amountMap(raw?.failed),
  };
}

function normalizePlans(value: unknown): AdminReportTotals["plans"] {
  const raw =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  return {
    starter: count(raw.starter),
    crm_system: count(raw.crm_system),
    full_automate: count(raw.full_automate),
  };
}

function normalizeMonths(
  value: unknown,
  keys: string[],
): AdminReportTotals["months"] {
  const rows = Array.isArray(value) ? value : [];
  const byKey = new Map<
    string,
    { paid: Record<string, number>; churnLost: number; churnBase: number | null }
  >();
  for (const entry of rows) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.key !== "string") continue;
    const baseRaw = row.churn_base;
    const churnBase =
      baseRaw === null || baseRaw === undefined || !Number.isFinite(Number(baseRaw))
        ? null
        : Math.max(0, Math.floor(Number(baseRaw)));
    byKey.set(row.key, {
      paid: amountMap(row.paid),
      churnLost: count(row.churn_lost),
      churnBase,
    });
  }
  return keys.map((key) => {
    const row = byKey.get(key);
    return {
      key,
      paid: row?.paid ?? {},
      churnLost: row?.churnLost ?? 0,
      churnBase: row?.churnBase ?? null,
    };
  });
}

export type AdminReportFees = {
  period: Record<string, CurrencyFeeSummary>;
  previous: Record<string, CurrencyFeeSummary>;
};

export async function captureReportChurnBase(
  admin: SupabaseClient,
): Promise<Result<{ inserted: boolean; monthKey: string | null; payingAccounts: number | null }>> {
  const { data, error } = await admin.rpc("capture_report_churn_base", { p_month_start: null });
  if (error) {
    return {
      ok: false,
      error: new AppError("CRM_DATA_FAILED", {
        detail: { stage: "churn-base", reason: error.message, code: error.code ?? null },
      }),
    };
  }
  const row = (data ?? {}) as Record<string, unknown>;
  return {
    ok: true,
    data: {
      inserted: row.inserted === true,
      monthKey: typeof row.month_key === "string" ? row.month_key : null,
      payingAccounts:
        typeof row.paying_accounts === "number" ? row.paying_accounts : null,
    },
  };
}

export async function getAdminReportData(
  key: AdminReportRangeKey,
  now: Date = new Date(),
): Promise<Result<AdminReportData>> {
  const supabase = await getServerSupabase();
  if (!supabase) {
    return {
      ok: false,
      error: new AppError("CRM_CONFIG_MISSING", {
        detail: { missing: ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"] },
      }),
    };
  }

  const range = adminReportRange(key, now);
  const totals = await query<RawTotals>(() =>
    supabase.rpc("admin_report_totals", {
      p_period_start: range.startIso,
      p_period_end: range.endIso,
      p_previous_start: range.previousStartIso,
      p_previous_end: range.previousEndIso,
      p_month_keys: range.months.map((month) => month.key),
      p_month_starts: range.months.map((month) => month.startIso),
      p_month_ends: range.months.map((month) => month.endIso),
    }),
  );
  if (!totals.ok) return totals;

  const raw = totals.data ?? {};
  const [catalog, feeRates] = await Promise.all([readPaymentCatalog(), readPaymentFeeRates()]);
  const prices: AdminReportPlanPrices = {
    starter: {
      priceCents: catalog.plans.starter.priceCents,
      pricePhpCentavos: catalog.plans.starter.pricePhpCentavos,
    },
    crm_system: {
      priceCents: catalog.plans.crm_system.priceCents,
      pricePhpCentavos: catalog.plans.crm_system.pricePhpCentavos,
    },
    full_automate: {
      priceCents: catalog.plans.full_automate.priceCents,
      pricePhpCentavos: catalog.plans.full_automate.pricePhpCentavos,
    },
  };

  const period = normalizePeriod(raw.period);
  const previous = normalizePeriod(raw.previous);
  const fees: AdminReportFees = {
    period: summarizePaymentFees(period.paidOrders, feeRates),
    previous: summarizePaymentFees(previous.paidOrders, feeRates),
  };
  const months = normalizeMonths(
    raw.months,
    range.months.map((month) => month.key),
  );

  return {
    ok: true,
    data: {
      range,
      prices,
      fees,
      churn: computeChurnMonths(range, months, now),
      totals: {
        plans: normalizePlans(raw.plans),
        activeSlots: count(raw.active_slots),
        period,
        previous,
        months,
      },
    },
  };
}
