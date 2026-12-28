import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { invoiceOverdueDaysFor, type CustomerInvoiceState } from "@/lib/invoice-words";
import { paymentsEmbed, receivedOnly } from "./payment-refunds";
import { query, type Result } from "./result";
import type { CardMoneyOwed, OpportunityCard } from "./types";

type InvoiceOwedRow = {
  contact_id: string | null;
  due_date: string;
  currency: string | null;
  state: CustomerInvoiceState;
  total_cents: number | string;
  payments: Array<{ amount_cents: number | string; refunded_at?: string | null }> | null;
};

/**
 * The money each card's client still owes, read once for the whole board.
 * Only sent invoices with a balance count, the same rule the Statement and
 * invoice list use. The oldest late day is the oldest due day past today.
 */
export async function attachPipelineCardFacts(
  supabase: SupabaseClient,
  tenantId: string,
  cards: OpportunityCard[],
  today: string,
): Promise<Result<OpportunityCard[]>> {
  if (cards.length === 0) return { ok: true, data: cards };
  const contactIds = [...new Set(cards.map((card) => card.contact.id))];
  const tenant = await query<{ currency_code: string | null } | null>(() =>
    supabase
      .from("tenants")
      .select("currency_code")
      .eq("id", tenantId)
      .maybeSingle<{ currency_code: string | null }>(),
  );
  if (!tenant.ok) return tenant;
  const currency = tenant.data?.currency_code ? tenant.data.currency_code.toUpperCase() : null;
  const result = await query<InvoiceOwedRow[]>(async () => {
    const payments = await paymentsEmbed(supabase);
    return supabase
      .from("customer_invoices")
      .select(
        `contact_id, due_date, currency, state, total_cents, payments:${payments}`,
      )
      .eq("tenant_id", tenantId)
      .in("contact_id", contactIds)
      .eq("state", "sent")
      .order("due_date", { ascending: true })
      .returns<InvoiceOwedRow[]>();
  });
  if (!result.ok) return result;

  const rows = Array.isArray(result.data) ? result.data : [];
  const byContact = new Map<string, CardMoneyOwed>();
  for (const row of rows) {
    if (!row.contact_id || row.state !== "sent") continue;
    // Another currency is never added in, and with no business currency there
    // is no amount to show.
    if (!currency || (row.currency ?? "").toUpperCase() !== currency) continue;
    const totalCents = Number(row.total_cents);
    const paidCents = receivedOnly(row.payments).reduce((sum, payment) => {
      const amount = Number(payment.amount_cents);
      return Number.isFinite(amount) && amount > 0 ? sum + amount : sum;
    }, 0);
    const owedCents = Math.max(totalCents - paidCents, 0);
    if (!Number.isFinite(owedCents) || owedCents <= 0) continue;
    const overdueDays = invoiceOverdueDaysFor(row.state, row.due_date, owedCents, today);
    const existing = byContact.get(row.contact_id);
    const oldestDaysLate = Math.max(existing?.oldestDaysLate ?? 0, overdueDays ?? 0);
    byContact.set(row.contact_id, {
      owedCents: (existing?.owedCents ?? 0) + owedCents,
      currency: existing?.currency ?? (row.currency ? row.currency.toUpperCase() : null),
      oldestDaysLate: oldestDaysLate > 0 ? oldestDaysLate : null,
    });
  }

  return {
    ok: true,
    data: cards.map((card) => ({
      ...card,
      money_owed: byContact.get(card.contact.id) ?? null,
    })),
  };
}
