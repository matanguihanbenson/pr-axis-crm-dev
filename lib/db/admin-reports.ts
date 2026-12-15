import "server-only";

import { getServerSupabase } from "@/lib/supabase/server";
import { readPaymentCatalog } from "@/lib/payments/prices";
import { AppError } from "@/lib/errors";
import {
  adminReportRange,
  type AdminReportData,
  type AdminReportPeriodTotals,
  type AdminReportPlanPrices,
  type AdminReportRangeKey,
  type AdminReportTotals,
  type AdminReportUpgrade,
} from "@/lib/reports/admin-reports";
import { query, type Result } from "./result";

type RawPeriod = {
  paid?: unknown;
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

function normalizePeriod(raw: RawPeriod | undefined): AdminReportPeriodTotals {
  return {
    paid: amountMap(raw?.paid),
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
): Array<{ key: string; paid: Record<string, number> }> {
  const rows = Array.isArray(value) ? value : [];
  const byKey = new Map<string, Record<string, number>>();
  for (const entry of rows) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.key === "string") byKey.set(row.key, amountMap(row.paid));
  }
  return keys.map((key) => ({ key, paid: byKey.get(key) ?? {} }));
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
  const catalog = await readPaymentCatalog();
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

  return {
    ok: true,
    data: {
      range,
      prices,
      totals: {
        plans: normalizePlans(raw.plans),
        activeSlots: count(raw.active_slots),
        period: normalizePeriod(raw.period),
        previous: normalizePeriod(raw.previous),
        months: normalizeMonths(
          raw.months,
          range.months.map((month) => month.key),
        ),
      },
    },
  };
}
