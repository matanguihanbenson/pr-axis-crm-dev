import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  mapContactMoney,
  type ContactMoneyData,
} from "@/lib/contact-money";
import { paymentsEmbed } from "./payment-refunds";
import { query, type Result } from "./result";

type RawContactMoneyInvoice = {
  id: string;
  number: string;
  state: string;
  total_cents: number | string;
  currency: string | null;
  issue_date: string;
  due_date: string;
  created_at: string;
  paid_at: string | null;
  paid_by_payments: boolean | null;
  payments: Array<{ amount_cents: number | string; paid_on: string; refunded_at?: string | null }> | null;
};

/**
 * One reading for the contact page Money block. It reads invoices and their
 * recorded payments for this contact in one tenant-filtered query, then uses
 * the shared Dashboard rules and due words to map the block. The tenant comes
 * from the session on the page, never from the URL.
 */
export async function getContactMoney(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
  options: {
    today: string;
    timeZone?: string;
    currency?: string | null;
    page?: number | string;
    addedOn?: string | null;
  },
): Promise<Result<ContactMoneyData>> {
  const result = await query<RawContactMoneyInvoice[]>(async () => {
    const payments = await paymentsEmbed(supabase);
    const { data, error } = await supabase
      .from("customer_invoices")
      .select(
        `id, number, state, total_cents, currency, issue_date, due_date, created_at, paid_at, paid_by_payments, payments:${payments}`,
      )
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .eq("contact_id", contactId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .returns<RawContactMoneyInvoice[]>();
    return { data: (data as RawContactMoneyInvoice[] | null) ?? [], error };
  });
  if (!result.ok) return result;
  return {
    ok: true,
    data: mapContactMoney(
      // Refunded payments stay in the read: the Money block splits them into
      // received money and the refund line, and never counts one twice.
      result.data,
      {
      today: options.today,
      timeZone: options.timeZone,
      currency: options.currency ?? null,
      page: options.page,
      addedOn: options.addedOn ?? null,
    }),
  };
}
