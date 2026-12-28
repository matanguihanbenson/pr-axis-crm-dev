import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { TAX_SET_ASIDE_KEY, storedTaxPercent } from "@/lib/tax-set-aside";
import { query, type Result } from "./result";
import { readModuleConfig } from "./module-config";

/** The share the owner set, or null when the field is empty. */
export async function readTaxPercent(
  client: SupabaseClient,
  tenantId: string,
): Promise<Result<number | null>> {
  const config = await readModuleConfig(client, tenantId);
  if (!config.ok) return config;
  return { ok: true, data: storedTaxPercent(config.data[TAX_SET_ASIDE_KEY]) };
}

/** Money received in the window, one bounded read over the payments. */
export async function readReceivedCents(
  client: SupabaseClient,
  tenantId: string,
  window: { from: string; to: string },
): Promise<Result<number>> {
  const rows = await query<Array<{ amount_cents: number }>>(() =>
    client
      .from("customer_invoice_payments")
      .select("amount_cents")
      .eq("tenant_id", tenantId)
      .gte("paid_on", window.from)
      .lte("paid_on", window.to),
  );
  if (!rows.ok) return rows;
  return {
    ok: true,
    data: rows.data.reduce((sum, row) => sum + Number(row.amount_cents ?? 0), 0),
  };
}
