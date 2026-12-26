import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { MONEY_RECEIVED_RULE } from "@/lib/report-income";
import { query, type Result } from "./result";

export type MoneyReceivedRow = {
  invoiceId: string | null;
  companyId: string | null;
  contactId: string | null;
  amountCents: number;
};

type RawRow = {
  amount_cents: number | string;
  invoice:
    | { id: string; contact_id: string | null; company_id: string | null }
    | Array<{ id: string; contact_id: string | null; company_id: string | null }>
    | null;
};

function whole(value: number | string | null | undefined): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? Math.round(amount) : 0;
}

/**
 * The one read behind the money received rule: recorded payments on sent or
 * paid invoices, by the day they arrived, narrow to the business currency when
 * one is set. Both the income block and the kept block read through it.
 */
export async function readMoneyReceived(
  supabase: SupabaseClient,
  tenantId: string,
  options: { from: string; to: string; currency: string | null },
): Promise<Result<MoneyReceivedRow[]>> {
  const result = await query<RawRow[]>(() => {
    const payments = supabase
      .from("customer_invoice_payments")
      .select(
        "amount_cents, invoice:customer_invoices!inner(id, contact_id, company_id, tenant_id, state, currency)",
      )
      .eq("tenant_id", tenantId)
      .gte("paid_on", options.from)
      .lte("paid_on", options.to)
      .eq("invoice.tenant_id", tenantId)
      .in("invoice.state", [...MONEY_RECEIVED_RULE.states]);
    return options.currency ? payments.eq("invoice.currency", options.currency) : payments;
  });
  if (!result.ok) return result;

  const rows: MoneyReceivedRow[] = [];
  for (const row of result.data) {
    const invoice = Array.isArray(row.invoice) ? row.invoice[0] : row.invoice;
    rows.push({
      invoiceId: invoice?.id ?? null,
      companyId: invoice?.company_id ?? null,
      contactId: invoice?.contact_id ?? null,
      amountCents: whole(row.amount_cents),
    });
  }
  return { ok: true, data: rows };
}
