import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { quoteWaitWords } from "@/lib/follow-up-nudges";
import { invoiceOverdueDaysFor, type CustomerInvoiceState } from "@/lib/invoice-words";
import { quoteTotalWords, quoteView, type QuoteAnswerSource, type QuoteStatus } from "@/lib/quotes-words";
import { REPORT_CHASE_ROWS } from "@/lib/report-chase";
import { query, type Result } from "./result";
import { paymentsEmbed, receivedOnly } from "./payment-refunds";

const SCAN_ROWS = 30;

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

type InvoiceRow = {
  id: string;
  number: string;
  due_date: string;
  state: CustomerInvoiceState;
  total_cents: number | string;
  currency: string;
  contact: Joined<{ id: string; name: string | null; email: string | null }>;
  company: Joined<{ name: string | null }>;
  payments: Array<{ amount_cents: number | string }> | null;
};

type QuoteRow = {
  id: string;
  number: string;
  status: QuoteStatus;
  valid_until: string | null;
  answer_source: QuoteAnswerSource | null;
  sent_at: string | null;
  last_chased_at: string | null;
  contact: Joined<{ name: string | null; email: string | null }>;
  lines: Array<{ quantity: number | string; unit_price_cents: number | string }> | null;
};

export type ChaseInvoice = {
  id: string;
  number: string;
  client: string | null;
  contactId: string | null;
  contactEmail: string | null;
  currency: string;
  owedCents: number;
  daysLate: number;
};

export type ChaseQuote = {
  id: string;
  number: string;
  client: string | null;
  contactEmail: string | null;
  amountWords: string;
  waitWords: string;
  lastChasedAt: string | null;
};

export type OpenChaseData = {
  invoices: ChaseInvoice[];
  quotes: ChaseQuote[];
  invoiceCount: number;
  quoteCount: number;
  otherCurrencies: string[];
};

/**
 * The money that still needs a nudge: the oldest late invoices and the longest
 * waiting quotes, in the business currency, three rows each. One reader serves
 * the Reports What to chase card and the contact page block; a `contactId`
 * narrows both reads to one person. It is one bounded read per part and never a
 * read per row, and a snooze never hides a row here.
 */
export async function getOpenChase(
  supabase: SupabaseClient,
  tenantId: string,
  options: { today: string; currency: string | null; contactId?: string | null },
): Promise<Result<OpenChaseData>> {
  const code = options.currency ? options.currency.toUpperCase() : null;

  const contactId = options.contactId ?? null;
  const [invoices, quotes] = await Promise.all([
    query<InvoiceRow[]>(async () => {
      const payments = await paymentsEmbed(supabase);
      const request = supabase
        .from("customer_invoices")
        .select(
          `id, number, due_date, state, total_cents, currency, contact:contacts(id, name, email), company:companies(name), payments:${payments}`,
        )
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .eq("state", "sent")
        .lt("due_date", options.today);
      return (contactId ? request.eq("contact_id", contactId) : request)
        .order("due_date", { ascending: true })
        .order("id", { ascending: true })
        .limit(SCAN_ROWS)
        .returns<InvoiceRow[]>();
    }),
    query<QuoteRow[]>(() => {
      const request = supabase
        .from("quotes")
        .select(
          "id, number, status, valid_until, answer_source, sent_at, last_chased_at, contact:contacts(name, email), lines:quote_lines(quantity, unit_price_cents)",
        )
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .eq("status", "sent");
      return (contactId ? request.eq("contact_id", contactId) : request)
        .order("sent_at", { ascending: true, nullsFirst: false })
        .order("id", { ascending: true })
        .limit(SCAN_ROWS)
        .returns<QuoteRow[]>();
    }),
  ]);
  if (!invoices.ok) return invoices;
  if (!quotes.ok) return quotes;

  const otherCurrencies = new Set<string>();
  const chaseInvoices: ChaseInvoice[] = [];
  for (const row of invoices.data) {
    const rowCode = (row.currency ?? "").toUpperCase();
    if (rowCode !== code) {
      if (rowCode) otherCurrencies.add(rowCode);
      continue;
    }
    const paid = receivedOnly(row.payments).reduce((sum, payment) => sum + Number(payment.amount_cents), 0);
    const owed = Math.max(Number(row.total_cents) - paid, 0);
    const daysLate = invoiceOverdueDaysFor(row.state, row.due_date, owed, options.today);
    if (daysLate === null) continue;
    chaseInvoices.push({
      id: row.id,
      number: row.number,
      client: one(row.contact)?.name ?? one(row.company)?.name ?? null,
      contactId: one(row.contact)?.id ?? null,
      contactEmail: one(row.contact)?.email?.trim() || null,
      currency: rowCode,
      owedCents: owed,
      daysLate,
    });
  }

  const chaseQuotes: ChaseQuote[] = [];
  for (const row of quotes.data) {
    if (quoteView(row.status, row.valid_until, options.today, row.answer_source).expired) continue;
    const total = (row.lines ?? []).reduce((sum, line) => {
      const quantity = Number(line.quantity);
      const unit = Number(line.unit_price_cents);
      if (!Number.isFinite(quantity) || !Number.isFinite(unit)) return sum;
      return sum + Math.round(quantity * unit);
    }, 0);
    chaseQuotes.push({
      id: row.id,
      number: row.number,
      client: one(row.contact)?.name ?? null,
      contactEmail: one(row.contact)?.email?.trim() || null,
      amountWords: quoteTotalWords(total, options.currency),
      waitWords: quoteWaitWords(row.sent_at, options.today),
      lastChasedAt: row.last_chased_at ?? null,
    });
  }

  return {
    ok: true,
    data: {
      invoices: chaseInvoices.slice(0, REPORT_CHASE_ROWS),
      quotes: chaseQuotes.slice(0, REPORT_CHASE_ROWS),
      invoiceCount: chaseInvoices.length,
      quoteCount: chaseQuotes.length,
      otherCurrencies: [...otherCurrencies].toSorted(),
    },
  };
}
