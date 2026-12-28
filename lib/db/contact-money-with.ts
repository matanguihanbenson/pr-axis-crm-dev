import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildMoneyWith,
  type MoneyWithFacts,
  type MoneyWithInvoice,
} from "@/lib/contact-money-with";
import { readRangePayments } from "./range-payments";
import { paymentsEmbed } from "./payment-refunds";
import { query, type Result } from "./result";

type RawInvoice = {
  state: string;
  due_date: string;
  total_cents: number | string;
  payments: Array<{
    amount_cents: number | string;
    paid_on: string;
    refunded_at?: string | null;
  }> | null;
};

export type ContactMoneyWithData = MoneyWithFacts & {
  invoices: number;
};

/**
 * The client page card: money that arrived this year from the refund-filtered
 * range read, then this client's invoices for the balance, the oldest late day
 * and the last payment that arrived.
 */
export async function getContactMoneyWith(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  options: { today: string; currency: string | null },
): Promise<Result<ContactMoneyWithData>> {
  const yearFrom = `${options.today.slice(0, 4)}-01-01`;
  const [yearPayments, invoices] = await Promise.all([
    readRangePayments(supabase, tenantId, { from: yearFrom, to: options.today }, options.currency),
    query<RawInvoice[]>(async () => {
      const payments = await paymentsEmbed(supabase);
      const { data, error } = await supabase
        .from("customer_invoices")
        .select(`state, due_date, total_cents, payments:${payments}`)
        .eq("tenant_id", tenantId)
        .eq("contact_id", contactId)
        .is("deleted_at", null)
        .returns<RawInvoice[]>();
      return { data: (data as RawInvoice[] | null) ?? [], error };
    }),
  ]);
  if (!yearPayments.ok) return yearPayments;
  if (!invoices.ok) return invoices;

  const receivedThisYearCents = yearPayments.data
    .filter((payment) => payment.contactId === contactId)
    .reduce((sum, payment) => sum + payment.amountCents, 0);

  const rows: MoneyWithInvoice[] = invoices.data.map((invoice) => ({
    state: invoice.state,
    dueDate: invoice.due_date,
    totalCents: Math.round(Number(invoice.total_cents) || 0),
    payments: (invoice.payments ?? [])
      .map((payment) => ({
        amountCents: Math.round(Number(payment.amount_cents) || 0),
        paidOn: payment.paid_on,
        refundedAt: payment.refunded_at ?? null,
      }))
      .filter((payment) => Number.isFinite(payment.amountCents) && payment.amountCents > 0),
  }));

  return {
    ok: true,
    data: {
      ...buildMoneyWith(rows, { today: options.today, receivedThisYearCents }),
      invoices: rows.length,
    },
  };
}
