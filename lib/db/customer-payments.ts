import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import type { InvoicePaymentMethod } from "@/lib/invoice-words";
import {
  parsePaymentDate,
  parsePaymentMethod,
  parsePaymentSearch,
  paymentMethodWords,
  type PaymentOverdueBlock,
} from "@/lib/payment-list";
import { attachRefundMarks } from "./customer-payment-refunds";
import { refundFilter, refundRuleReady } from "./payment-refunds";
import { getMoneyAtAGlance } from "./money";
import { profileNames } from "./profile-names";
import { query, type Result } from "./result";

export const PAYMENT_PAGE_SIZE = 50;

export type PaymentListRow = {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  amountCents: number;
  currency: string;
  paidOn: string;
  method: InvoicePaymentMethod;
  methodWords: string;
  note: string | null;
  /** The reference the recorder typed, kept in the payment note. */
  reference: string | null;
  recordedBy: string | null;
  recordedByName: string | null;
  createdAt: string;
  contactName: string | null;
  companyName: string | null;
  /** The day the money went back, or null when the payment was received. */
  refundedOn?: string | null;
};

export type PaymentListFilters = {
  from?: string;
  to?: string;
  method?: InvoicePaymentMethod | "";
  query?: string;
  invoiceId?: string;
  /** A real client filter: only this contact's payments. */
  contactId?: string;
};

type RawContactPaymentRow = {
  id: string;
  invoice_id: string;
  amount_cents: number | string;
  paid_on: string;
  method: InvoicePaymentMethod;
  note: string | null;
  recorded_by: string | null;
  created_at: string;
  invoice:
    | {
        number: string | null;
        currency: string | null;
        contact: { name: string | null } | null;
        company: { name: string | null } | null;
      }
    | null;
};

const CONTACT_PAYMENT_LIMIT = 5000;

/**
 * This contact's payments, newest first. The page read hands these filters to
 * the payments function only when no client filter is on, so a client filter
 * reads the rows here, with the same rules: sent or paid invoice, no refunded
 * money, and the words narrow within the client.
 */
async function readContactPaymentRows(
  supabase: SupabaseClient,
  tenantId: string,
  filters: PaymentListFilters,
): Promise<Result<RawContactPaymentRow[]>> {
  const ready = await refundRuleReady(supabase);
  const result = await query<RawContactPaymentRow[] | null>(() => {
    let request = supabase
      .from("customer_invoice_payments")
      .select(
        "id, invoice_id, amount_cents, paid_on, method, note, recorded_by, created_at, invoice:customer_invoices!inner(number, currency, state, contact_id, contact:contacts(name), company:companies(name))",
      )
      .eq("tenant_id", tenantId)
      .eq("invoice.tenant_id", tenantId)
      .eq("invoice.contact_id", filters.contactId ?? "")
      .in("invoice.state", ["sent", "paid"])
      .order("paid_on", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(CONTACT_PAYMENT_LIMIT);
    const from = parsePaymentDate(filters.from);
    if (from) request = request.gte("paid_on", from);
    const to = parsePaymentDate(filters.to);
    if (to) request = request.lte("paid_on", to);
    const method = parsePaymentMethod(filters.method);
    if (method) request = request.eq("method", method);
    if (filters.invoiceId) request = request.eq("invoice_id", filters.invoiceId);
    request = refundFilter(ready, request);
    return request.returns<RawContactPaymentRow[]>();
  });
  if (!result.ok) return result;
  return { ok: true, data: result.data ?? [] };
}

function oneName(value: { name: string | null } | Array<{ name: string | null }> | null): string | null {
  if (!value) return null;
  return (Array.isArray(value) ? value[0] : value)?.name ?? null;
}

function contactRowWords(row: RawContactPaymentRow): PaymentListRow {
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    invoiceNumber: row.invoice?.number ?? "",
    amountCents: Number(row.amount_cents),
    currency: row.invoice?.currency ?? "USD",
    paidOn: row.paid_on,
    method: row.method,
    methodWords: paymentMethodWords(row.method),
    note: row.note,
    reference: row.note,
    recordedBy: row.recorded_by,
    recordedByName: null,
    createdAt: row.created_at,
    contactName: oneName(row.invoice?.contact ?? null),
    companyName: oneName(row.invoice?.company ?? null),
  };
}

async function readContactPaymentPage(
  supabase: SupabaseClient,
  tenantId: string,
  filters: PaymentListFilters,
  limit: number,
  offset: number,
): Promise<Result<PaymentPage>> {
  const result = await readContactPaymentRows(supabase, tenantId, filters);
  if (!result.ok) return result;
  const words = parsePaymentSearch(filters.query).toLowerCase();
  const kept = result.data
    .map(contactRowWords)
    .filter((row) =>
      words
        ? [row.contactName, row.companyName, row.invoiceNumber]
            .filter((text): text is string => Boolean(text))
            .some((text) => text.toLowerCase().includes(words))
        : true,
    );
  const names = await profileNames(
    kept.map((row) => row.recordedBy).filter((id): id is string => Boolean(id)),
  );
  const rows = kept.slice(offset, offset + limit).map((row) => ({
    ...row,
    recordedByName: row.recordedBy ? names.get(row.recordedBy)?.trim() || null : null,
  }));
  return {
    ok: true,
    data: {
      rows,
      total: kept.length,
      totalCents: kept.reduce((sum, row) => sum + row.amountCents, 0),
    },
  };
}

/** The contact's name, held to this business, or null when the id is not ours. */
export async function readPaymentContactName(
  supabase: SupabaseClient,
  tenantId: string,
  contactId: string,
): Promise<Result<string | null>> {
  if (!contactId) return { ok: true, data: null };
  const result = await query<{ name: string | null } | null>(() =>
    supabase
      .from("contacts")
      .select("name")
      .eq("tenant_id", tenantId)
      .eq("id", contactId)
      .maybeSingle<{ name: string | null }>(),
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data?.name ?? null };
}

type RawPaymentRow = {
  id: string;
  invoiceId: string;
  invoiceNumber: string | null;
  amountCents: number | string;
  currency: string | null;
  paidOn: string;
  method: InvoicePaymentMethod;
  note: string | null;
  recordedBy: string | null;
  createdAt: string;
  contactName: string | null;
  companyName: string | null;
};

type RawPage = {
  total?: number | string;
  totalCents?: number | string;
  rows?: RawPaymentRow[];
};

type PaymentPage = {
  rows: PaymentListRow[];
  total: number;
  totalCents: number;
};

async function readPaymentPage(
  supabase: SupabaseClient,
  tenantId: string,
  filters: PaymentListFilters,
  limit: number,
  offset: number,
): Promise<Result<PaymentPage>> {
  if (filters.contactId) {
    return readContactPaymentPage(supabase, tenantId, filters, limit, offset);
  }
  const result = await query<RawPage | null>(() =>
    supabase.rpc("list_payments_page", {
      p_tenant_id: tenantId,
      p_from: parsePaymentDate(filters.from) || null,
      p_to: parsePaymentDate(filters.to) || null,
      p_method: parsePaymentMethod(filters.method) || null,
      p_query: parsePaymentSearch(filters.query) || null,
      p_invoice_id: filters.invoiceId || null,
      p_limit: limit,
      p_offset: offset,
    }),
  );
  if (!result.ok) return result;

  const rawRows = Array.isArray(result.data?.rows) ? result.data.rows : [];
  const names = await profileNames(
    rawRows.map((row) => row.recordedBy).filter((id): id is string => Boolean(id)),
  );

  return {
    ok: true,
    data: {
      total: Number(result.data?.total ?? 0),
      totalCents: Number(result.data?.totalCents ?? 0),
      rows: rawRows.map((row) => ({
        id: row.id,
        invoiceId: row.invoiceId,
        invoiceNumber: row.invoiceNumber ?? "",
        amountCents: Number(row.amountCents),
        currency: row.currency ?? "USD",
        paidOn: row.paidOn,
        method: row.method,
        methodWords: paymentMethodWords(row.method),
        note: row.note,
        reference: row.note,
        recordedBy: row.recordedBy,
        recordedByName: row.recordedBy ? names.get(row.recordedBy)?.trim() || null : null,
        createdAt: row.createdAt,
        contactName: row.contactName,
        companyName: row.companyName,
      })),
    },
  };
}

/** One page of recorded payments for this business, newest first. */
export async function listPayments(
  supabase: SupabaseClient,
  tenantId: string,
  options: PaymentListFilters & { page?: number } = {},
): Promise<Result<PaymentPage & { page: number }>> {
  const page = Math.max(1, options.page ?? 1);
  const result = await readPaymentPage(
    supabase,
    tenantId,
    options,
    PAYMENT_PAGE_SIZE,
    (page - 1) * PAYMENT_PAGE_SIZE,
  );
  if (!result.ok) return result;
  // The refund day is read for this page's own rows only, and the mark stays
  // off when the database has no refund column yet.
  const marks = await attachRefundMarks(
    supabase,
    tenantId,
    result.data.rows.map((row) => row.id),
  );
  const rows = result.data.rows.map((row) => ({
    ...row,
    refundedOn: marks.get(row.id) ?? null,
  }));
  return { ok: true, data: { ...result.data, rows, page } };
}

/** Every matching payment for a CSV download, newest first, in pages. */
export async function listPaymentsForExport(
  supabase: SupabaseClient,
  tenantId: string,
  filters: PaymentListFilters = {},
): Promise<Result<PaymentListRow[]>> {
  const rows: PaymentListRow[] = [];
  let offset = 0;
  let total = Number.POSITIVE_INFINITY;
  const pageSize = 100;
  while (rows.length < total) {
    const result = await readPaymentPage(supabase, tenantId, filters, pageSize, offset);
    if (!result.ok) return result;
    total = result.data.total;
    rows.push(...result.data.rows);
    if (result.data.rows.length < pageSize) break;
    offset += pageSize;
  }
  return { ok: true, data: rows };
}

export type PaymentStrip = {
  thisMonthCents: number;
  lastMonthCents: number;
  /** Every payment the business holds in its own currency. */
  count: number;
  totalCents: number;
};

/** This month and last month received, in the business currency, from one read. */
export async function readPaymentsStrip(
  supabase: SupabaseClient,
  tenantId: string,
  input: {
    currency: string | null;
    thisFrom: string;
    thisTo: string;
    lastFrom: string;
    lastTo: string;
  },
): Promise<Result<PaymentStrip>> {
  const result = await query<PaymentStrip | null>(() =>
    supabase.rpc("payments_strip_summary", {
      p_tenant_id: tenantId,
      p_currency: input.currency,
      p_this_from: input.thisFrom || null,
      p_this_to: input.thisTo || null,
      p_last_from: input.lastFrom || null,
      p_last_to: input.lastTo || null,
    }),
  );
  if (!result.ok) return result;
  if (!result.data) {
    return {
      ok: false,
      error: new AppError("CRM_DATA_FAILED", {
        detail: { reason: "payments_strip_summary returned no row" },
      }),
    };
  }
  return {
    ok: true,
    data: {
      thisMonthCents: Number(result.data.thisMonthCents ?? 0),
      lastMonthCents: Number(result.data.lastMonthCents ?? 0),
      count: Number(result.data.count ?? 0),
      totalCents: Number(result.data.totalCents ?? 0),
    },
  };
}

/** This month and last month received from one contact, same refund rule. */
export async function readPaymentsStripByContact(
  supabase: SupabaseClient,
  tenantId: string,
  input: {
    contactId: string;
    currency: string | null;
    thisFrom: string;
    thisTo: string;
    lastFrom: string;
    lastTo: string;
  },
): Promise<Result<PaymentStrip>> {
  const ready = await refundRuleReady(supabase);
  const result = await query<Array<{ amount_cents: number | string; paid_on: string }> | null>(() => {
    let request = supabase
      .from("customer_invoice_payments")
      .select("amount_cents, paid_on, invoice:customer_invoices!inner(state, contact_id)")
      .eq("tenant_id", tenantId)
      .eq("invoice.tenant_id", tenantId)
      .eq("invoice.contact_id", input.contactId)
      .in("invoice.state", ["sent", "paid"])
      .gte("paid_on", input.lastFrom || input.thisFrom)
      .lte("paid_on", input.thisTo || input.lastTo)
      .limit(CONTACT_PAYMENT_LIMIT);
    request = refundFilter(ready, request);
    return request.returns<Array<{ amount_cents: number | string; paid_on: string }>>();
  });
  if (!result.ok) return result;
  let thisMonthCents = 0;
  let lastMonthCents = 0;
  for (const row of result.data ?? []) {
    const cents = Number(row.amount_cents);
    if (row.paid_on >= input.thisFrom && row.paid_on <= input.thisTo) thisMonthCents += cents;
    if (row.paid_on >= input.lastFrom && row.paid_on <= input.lastTo) lastMonthCents += cents;
  }
  return {
    ok: true,
    data: { thisMonthCents, lastMonthCents, count: 0, totalCents: 0 },
  };
}

/** Overdue sent invoices from the shared money reader, oldest due day first. */
export async function readPaymentsOverdue(
  supabase: SupabaseClient,
  tenantId: string,
  today: string,
): Promise<Result<PaymentOverdueBlock>> {
  const result = await getMoneyAtAGlance(supabase, tenantId, today);
  if (!result.ok) return result;
  const rows = result.data.rows
    .filter((row) => row.daysLate > 0)
    .slice(0, 3);
  return {
    ok: true,
    data: {
      count: result.data.pastDueCount,
      totalCents: result.data.pastDueCents,
      rows,
    },
  };
}

/** The invoice number that labels an invoice filter, held to this business. */
export async function readPaymentInvoiceNumber(
  supabase: SupabaseClient,
  tenantId: string,
  invoiceId: string | undefined,
): Promise<Result<string | null>> {
  if (!invoiceId) return { ok: true, data: null };
  const result = await query<{ number: string } | null>(() =>
    supabase
      .from("customer_invoices")
      .select("number")
      .eq("tenant_id", tenantId)
      .eq("id", invoiceId)
      .maybeSingle<{ number: string }>(),
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data?.number ?? null };
}
