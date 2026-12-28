import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  INVOICE_STATE,
  invoiceOverdueDaysFor,
  invoiceTotalWords,
  type CustomerInvoiceState,
} from "@/lib/invoice-words";
import { quoteView, QUOTE_STATUS, type QuoteAnswerSource, type QuoteStatus } from "@/lib/quotes-words";
import { formatDate } from "@/lib/utils/format";
import { paymentsEmbed, receivedOnly } from "./payment-refunds";
import { query, queryPage, type Result } from "./result";
import { z } from "zod";

const FIVE_ROWS = 5;

export type ProjectDocument = {
  id: string;
  kind: "invoice" | "quote";
  number: string;
  href: string;
  dateLabel: string;
  amountWords: string;
  stateWords: string;
  overdueDays: number | null;
  at: string;
};

export type ProjectDocuments = {
  rows: ProjectDocument[];
  invoiceCount: number;
  quoteCount: number;
  lastActivityAt: string | null;
};

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

type InvoiceRow = {
  id: string;
  number: string;
  issue_date: string;
  due_date: string;
  state: CustomerInvoiceState;
  total_cents: number | string;
  currency: string;
  created_at: string;
  payments: Array<{ amount_cents: number | string }> | null;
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

/**
 * The project's own documents, newest first. One call, one bounded read of
 * invoices for the project's client and one of their quotes, plus the client's
 * newest activity. The project has no invoice or quote column of its own, so the
 * link is the same client link the money block uses.
 */
export async function listProjectDocuments(
  supabase: SupabaseClient,
  tenantId: string,
  options: {
    companyId: string | null;
    contactId: string | null;
    today: string;
    timeZone: string;
    currency: string | null;
  },
): Promise<Result<ProjectDocuments>> {
  const companyId = z.uuid().safeParse(options.companyId).success ? options.companyId : null;
  const contactId = z.uuid().safeParse(options.contactId).success ? options.contactId : null;
  if (!companyId && !contactId) {
    return { ok: true, data: { rows: [], invoiceCount: 0, quoteCount: 0, lastActivityAt: null } };
  }

  // A refunded payment stays on this invoice row on purpose: the list is
  // history, and only the money sums leave it out.
  const payments = await paymentsEmbed(supabase);
  const invoiceRequest = () => {
    const base = supabase
      .from("customer_invoices")
      .select(`id, number, issue_date, due_date, state, total_cents, currency, created_at, payments:${payments}`, {
        count: "exact",
      })
      .eq("tenant_id", tenantId)
      .is("deleted_at", null);
    return (companyId ? base.eq("company_id", companyId) : base.eq("contact_id", contactId))
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(FIVE_ROWS)
      .returns<InvoiceRow[]>();
  };

  const quoteSelect =
    "id, number, status, valid_until, answer_source, created_at, lines:quote_lines(quantity, unit_price_cents)";
  const quoteRequest = () => {
    const base = supabase
      .from("quotes")
      .select(`${quoteSelect}, contact:contacts!inner(id, company_id, last_activity_at)`, {
        count: "exact",
      })
      .eq("tenant_id", tenantId)
      .is("deleted_at", null);
    return (companyId ? base.eq("contacts.company_id", companyId) : base.eq("contact_id", contactId))
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(FIVE_ROWS);
  };

  const [invoices, quotes, contactRow] = await Promise.all([
    queryPage<InvoiceRow>(invoiceRequest),
    queryPage<QuoteRow & { contact: Joined<{ last_activity_at: string | null }> }>(quoteRequest),
    contactId
      ? query<{ last_activity_at: string | null } | null>(() =>
          supabase
            .from("contacts")
            .select("last_activity_at")
            .eq("tenant_id", tenantId)
            .eq("id", contactId)
            .maybeSingle<{ last_activity_at: string | null }>(),
        )
      : Promise.resolve({ ok: true as const, data: null }),
  ]);
  if (!invoices.ok) return invoices;
  if (!quotes.ok) return quotes;

  const invoiceRows = invoices.data.rows;
  const rows: ProjectDocument[] = invoiceRows.map((row) => {
    const paid = receivedOnly(row.payments).reduce(
      (sum, payment) => sum + Number(payment.amount_cents),
      0,
    );
    const owed = row.state === "sent" ? Math.max(Number(row.total_cents) - paid, 0) : 0;
    return {
      id: row.id,
      kind: "invoice",
      number: row.number,
      href: `/invoices/${row.id}`,
      dateLabel: formatDate(`${row.issue_date}T12:00:00Z`, "UTC"),
      amountWords: invoiceTotalWords(Number(row.total_cents), row.currency),
      stateWords: INVOICE_STATE[row.state],
      overdueDays: invoiceOverdueDaysFor(row.state, row.due_date, owed, options.today),
      at: row.created_at,
    };
  });

  for (const row of quotes.data.rows) {
    const view = quoteView(row.status, row.valid_until, options.today, row.answer_source);
    const total = (row.lines ?? []).reduce((sum, line) => {
      const quantity = Number(line.quantity);
      const unit = Number(line.unit_price_cents);
      if (!Number.isFinite(quantity) || !Number.isFinite(unit)) return sum;
      return sum + Math.round(quantity * unit);
    }, 0);
    rows.push({
      id: row.id,
      kind: "quote",
      number: row.number,
      href: `/quotes/${row.id}`,
      dateLabel: formatDate(row.created_at, options.timeZone),
      amountWords: invoiceTotalWords(total, options.currency),
      stateWords: view.statusWords ?? QUOTE_STATUS[row.status],
      overdueDays: null,
      at: row.created_at,
    });
  }

  const activityDates = [
    ...quotes.data.rows.map((row) => one(row.contact)?.last_activity_at ?? null),
    contactRow.ok ? (contactRow.data?.last_activity_at ?? null) : null,
  ].filter((value): value is string => !!value);

  return {
    ok: true,
    data: {
      rows: rows
        .toSorted((left, right) => right.at.localeCompare(left.at) || right.id.localeCompare(left.id))
        .slice(0, FIVE_ROWS),
      invoiceCount: invoices.data.total,
      quoteCount: quotes.data.total,
      lastActivityAt: activityDates.toSorted().at(-1) ?? null,
    },
  };
}
