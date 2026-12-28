import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { withoutRefunded } from "./payment-refunds";
import { query, type Result } from "./result";

export type ClientPaymentsRow = { key: string; name: string; count: number; cents: number };

export type ClientPayments = { rows: ClientPaymentsRow[]; otherCurrencies: string[] };

type Joined = { name: string | null } | { name: string | null }[] | null;
type Row = {
  amount_cents: number | string;
  invoice: { currency: string; contact: Joined; company: Joined } | null;
};

function one(value: Joined): { name: string | null } | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

/** Every client with payments in the last 90 days, with its total, in one read. */
export async function readPaymentsByClient(
  supabase: SupabaseClient,
  tenantId: string,
  options: { currency: string; since: string },
): Promise<Result<ClientPayments>> {
  const result = await query<Row[]>(async () => {
    const request = supabase
      .from("customer_invoice_payments")
      .select("amount_cents, invoice:customer_invoices(currency, contact:contacts(name), company:companies(name))")
      .eq("tenant_id", tenantId)
      .gte("paid_on", options.since);
    // Awaiting a PostgREST builder unwraps it to its response type; the builder
    // is what comes back, so the cast restores it.
    const filtered = (await withoutRefunded(supabase, request)) as unknown as typeof request;
    return filtered.limit(500).returns<Row[]>();
  });
  if (!result.ok) return result;

  const code = options.currency.toUpperCase();
  const byClient = new Map<string, ClientPaymentsRow>();
  const others = new Set<string>();
  for (const row of result.data) {
    const invoice = row.invoice ?? null;
    const rowCode = (invoice?.currency ?? "").trim().toUpperCase();
    if (rowCode !== code) {
      if (rowCode) others.add(rowCode);
      continue;
    }
    const name = (one(invoice?.contact ?? null)?.name ?? one(invoice?.company ?? null)?.name ?? "").trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const current = byClient.get(key) ?? { key, name, count: 0, cents: 0 };
    current.count += 1;
    current.cents += Math.max(Number(row.amount_cents), 0);
    byClient.set(key, current);
  }
  return {
    ok: true,
    data: {
      rows: [...byClient.values()].sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name)),
      otherCurrencies: [...others].toSorted(),
    },
  };
}
