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
      p_contact_id: filters.contactId || null,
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
    contactId?: string;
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
      p_contact_id: input.contactId || null,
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
