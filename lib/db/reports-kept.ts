import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { reportRange } from "./reports";
import { getReportMoney } from "./reports-money";
import { readMoneyReceived } from "./money-received";
import type { Result } from "./result";

/**
 * What was kept in the calendar month before today, by the same money received
 * rule and the same expenses read the range uses. Null means there is nothing
 * to compare with: no business currency, or no money in or out that month.
 */
export async function getKeptLastMonth(
  supabase: SupabaseClient,
  tenantId: string,
  options: { today: string; timeZone: string; currency: string | null },
): Promise<Result<number | null>> {
  if (!options.currency) return { ok: true, data: null };
  const range = reportRange("last_month", options.today, options.timeZone);
  const [received, money] = await Promise.all([
    readMoneyReceived(supabase, tenantId, {
      from: range.from,
      to: range.to,
      currency: options.currency,
    }),
    getReportMoney(supabase, tenantId, {
      from: range.from,
      to: range.to,
      currency: options.currency,
    }),
  ]);
  if (!received.ok) return received;
  if (!money.ok) return money;
  const inCents = received.data.reduce((sum, row) => sum + row.amountCents, 0);
  const outCents = money.data.find((row) => row.currency === options.currency)?.outCents ?? 0;
  if (inCents === 0 && outCents === 0) return { ok: true, data: null };
  return { ok: true, data: inCents - outCents };
}
