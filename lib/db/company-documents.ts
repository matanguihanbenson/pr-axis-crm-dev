import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { INVOICE_STATE, type CustomerInvoiceState, invoiceMoneyWords } from "@/lib/invoice-words";
import {
  quoteTotalCents,
  quoteTotalWords,
  quoteView,
  type QuoteAnswerSource,
  type QuoteStatus,
} from "@/lib/quotes-words";
import { formatDate } from "@/lib/utils/format";
import { query, type Result } from "./result";

const FIVE_ROWS = 5;

export type CompanyDocument = {
  id: string;
  kind: "invoice" | "quote";
  number: string;
  href: string;
  dateLabel: string;
  amountWords: string;
  stateWords: string;
};

type InvoiceRow = {
  id: string;
  number: string;
  issue_date: string;
  state: CustomerInvoiceState;
  total_cents: number | string;
  currency: string;
  created_at: string;
};

type QuoteRow = {
  id: string;
  number: string;
  status: QuoteStatus;
  valid_until: string | null;
  answer_source: QuoteAnswerSource | null;
  created_at: string;
  lines: Array<{ quantity: number | string; unit_price_cents: number | string }> | null;
};

export type CompanyDocumentsOptions = {
  today: string;
  timeZone: string;
  currency: string | null;
};

/**
 * The five newest invoices and quotes for one company, newest first. Two reads
 * in one call: invoices linked to the company, and quotes linked to a person at
 * the company. Every read names the business, so another business's company id
 * finds no rows. The amounts use each invoice's own currency and the business
 * currency for quotes, through the same word helpers the lists use.
 */
export async function listCompanyDocuments(
  supabase: SupabaseClient,
  tenantId: string,
  companyId: string,
  options: CompanyDocumentsOptions,
): Promise<Result<CompanyDocument[]>> {
  const [invoices, quotes] = await Promise.all([
    query<InvoiceRow[]>(() =>
      supabase
        .from("customer_invoices")
        .select("id, number, issue_date, state, total_cents, currency, created_at")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .eq("company_id", companyId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(FIVE_ROWS)
        .returns<InvoiceRow[]>(),
    ),
    query<QuoteRow[]>(() =>
      supabase
        .from("quotes")
        .select(
          "id, number, status, valid_until, answer_source, created_at, lines:quote_lines(quantity, unit_price_cents), contact:contacts!inner(company_id)",
        )
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .eq("contact.company_id", companyId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(FIVE_ROWS)
        .returns<QuoteRow[]>(),
    ),
  ]);
  if (!invoices.ok) return invoices;
  if (!quotes.ok) return quotes;

  const invoiceItems: Array<CompanyDocument & { at: string }> = invoices.data.map((row) => ({
    id: row.id,
    kind: "invoice",
    number: row.number,
    href: `/invoices/${row.id}`,
    dateLabel: formatDate(`${row.issue_date}T12:00:00Z`, "UTC"),
    amountWords: invoiceMoneyWords(Number(row.total_cents), row.currency),
    stateWords: INVOICE_STATE[row.state],
    at: row.created_at,
  }));

  const quoteItems: Array<CompanyDocument & { at: string }> = quotes.data.map((row) => {
    const view = quoteView(row.status, row.valid_until, options.today, row.answer_source);
    const totalCents = quoteTotalCents(
      (row.lines ?? []).map((line) => ({
        description: "",
        quantity: Number(line.quantity),
        unitPriceCents: Number(line.unit_price_cents),
      })),
    );
    return {
      id: row.id,
      kind: "quote",
      number: row.number,
      href: `/quotes/${row.id}`,
      dateLabel: formatDate(row.created_at, options.timeZone),
      amountWords: quoteTotalWords(totalCents, options.currency),
      stateWords: view.statusWords,
      at: row.created_at,
    };
  });

  return {
    ok: true,
    data: [...invoiceItems, ...quoteItems]
      .toSorted((left, right) => right.at.localeCompare(left.at) || right.id.localeCompare(left.id))
      .slice(0, FIVE_ROWS)
      .map(({ at: _at, ...document }) => document),
  };
}
