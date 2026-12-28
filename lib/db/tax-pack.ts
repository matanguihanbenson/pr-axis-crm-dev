import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "@/lib/booking";
import {
  TAX_PACK,
  taxPackCategoryLines,
  taxPackLines,
  type TaxPackCurrencyBlock,
  type TaxPackFacts,
  type TaxPackSpending,
} from "@/lib/tax-pack";
import { TAX_SET_ASIDE_DAYS, taxSetAsideCents } from "@/lib/tax-set-aside";
import { formatDate } from "@/lib/utils/format";
import { getExpenseCategoryTotals } from "./report-expense-categories";
import { getReportMoney } from "./reports-money";
import type { Result } from "./result";
import { readReceivedCents, readTaxPercent } from "./tax-set-aside";

export type TaxPackYear = { key: string; label: string; from: string; to: string };

/**
 * The tax pack, from the same reads Reports already makes: the money block for
 * the year, the spending categories per currency, and the 90 day tax set-aside
 * the tax card shows. Nothing here is counted a second way.
 */
export async function getTaxPackFacts(
  supabase: SupabaseClient,
  tenant: { id: string; business_name: string; currency_code: string | null },
  year: TaxPackYear,
  today: string,
): Promise<Result<TaxPackFacts>> {
  const currency = tenant.currency_code ?? "USD";
  const [money, taxPercent] = await Promise.all([
    getReportMoney(supabase, tenant.id, {
      from: year.from,
      to: year.to,
      currency: tenant.currency_code,
    }),
    readTaxPercent(supabase, tenant.id),
  ]);
  if (!money.ok) return money;
  if (!taxPercent.ok) return taxPercent;

  const blocks: TaxPackCurrencyBlock[] = money.data
    .map((row) => ({
      currency: row.currency,
      inCents: row.inCents,
      refundedCents: row.refundedCents ?? 0,
      outCents: row.outCents,
      keptCents: row.leftCents,
    }))
    .filter((block) => block.inCents > 0 || block.refundedCents > 0 || block.outCents > 0);

  const spending: TaxPackSpending[] = [];
  for (const block of blocks) {
    if (block.outCents <= 0) continue;
    const categories = await getExpenseCategoryTotals(
      supabase,
      tenant.id,
      { from: year.from, to: year.to },
      block.currency,
    );
    if (!categories.ok) return categories;
    spending.push({
      currency: block.currency,
      rows: categories.data.rows.map((row) => ({ label: row.label, amountCents: row.amountCents })),
      otherCurrencies: categories.data.otherCurrencies,
    });
  }

  let taxReceivedCents = 0;
  let putAsideCents: number | null = null;
  if (taxPercent.data !== null) {
    const window = { from: addDays(today, -(TAX_SET_ASIDE_DAYS - 1)), to: today };
    const received = await readReceivedCents(supabase, tenant.id, window);
    if (!received.ok) return received;
    taxReceivedCents = received.data;
    putAsideCents = taxSetAsideCents(received.data, taxPercent.data);
  }

  const lines = taxPackLines({
    yearLabel: year.label,
    blocks,
    taxPercent: taxPercent.data,
    taxSetAsideCents: putAsideCents,
    taxReceivedCents,
    currency,
  });
  const others = spending.flatMap((block) => block.otherCurrencies);
  const otherLine = TAX_PACK.otherCurrencies([...new Set(others)]);
  if (otherLine) lines.push({ label: TAX_PACK.parts.spent, value: otherLine });

  return {
    ok: true,
    data: {
      businessName: tenant.business_name,
      yearLabel: year.label,
      title: TAX_PACK.title,
      periodLabel: year.label,
      lines,
      listHeading: TAX_PACK.categories,
      list: taxPackCategoryLines(spending, year.label),
      footer: `${tenant.business_name} · Made on ${formatDate(today, "UTC")}`,
      infoTitle: year.label,
    },
  };
}
