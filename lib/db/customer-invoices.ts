import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { fireAutomationTrigger } from "@/lib/automations-hooks";
import { addDays } from "@/lib/booking";
import {
  INVOICE_PAYMENT_METHOD_LABEL,
  INVOICE_STATE,
  invoiceOverdueDaysFor,
  type CustomerInvoiceState,
  type InvoicePaymentMethod,
} from "@/lib/invoice-words";
import { AppError } from "@/lib/errors";
import { isDepositInvoiceLine } from "@/lib/invoice-deposit";
import { filterInvoiceRows } from "@/lib/invoice-list";
import { query, queryPage, type Result } from "./result";
import { paymentsEmbed, receivedOnly } from "./payment-refunds";

export const INVOICE_PAGE_SIZE = 50;

export type CustomerInvoiceListRow = {
  id: string;
  number: string;
  customerName: string | null;
  companyName: string | null;
  issueDate: string;
  dueDate: string;
  currency: string;
  totalCents: number;
  paidCents: number;
  owedCents: number;
  state: CustomerInvoiceState;
  stateWords: string;
  pastDue: boolean;
  overdueDays: number | null;
  contactId: string | null;
  contactEmail: string | null;
  /** Payments received inside the report range, when that filter is active. */
  paidInRangeCents?: number;
  /** The instant a send later is set for, or null. */
  scheduledSendAt?: string | null;
};

export type CustomerInvoiceLine = {
  id: string;
  description: string;
  quantity: number;
  unitPriceCents: number;
  amountCents: number;
  position: number;
};

export type CustomerInvoicePayment = {
  id: string;
  amountCents: number;
  paidOn: string;
  method: InvoicePaymentMethod;
  methodWords: string;
  note: string | null;
  recordedBy: string | null;
  createdAt: string;
  /** The day the money went back, or null when the payment was received. */
  refundedOn?: string | null;
  refundReason?: string | null;
};

export type CustomerInvoiceDetail = {
  id: string;
  number: string;
  companyId: string | null;
  contactId: string | null;
  quoteId: string | null;
  quoteNumber: string | null;
  quoteTitle: string | null;
  contactName: string | null;
  customerName: string | null;
  companyName: string | null;
  issueDate: string;
  dueDate: string;
  currency: string;
  note: string | null;
  state: CustomerInvoiceState;
  stateWords: string;
  totalCents: number;
  paidCents: number;
  owedCents: number;
  paidByPayments: boolean;
  sentAt: string | null;
  paidAt: string | null;
  voidedAt: string | null;
  createdAt: string;
  pastDue: boolean;
  overdueDays: number | null;
  contactEmail: string | null;
  lines: CustomerInvoiceLine[];
  payments: CustomerInvoicePayment[];
};

export type CustomerInvoiceSummary = {
  openCount: number;
  openCents: number;
  pastDueCount: number;
};

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

type ListRow = {
  id: string;
  number: string;
  issue_date: string;
  due_date: string;
  currency: string;
  state: CustomerInvoiceState;
  total_cents: number | string;
  created_at: string;
  contact: Joined<{ id?: string; name: string | null; email?: string | null }>;
  company: Joined<{ name: string | null }>;
  payments: Array<{ amount_cents: number | string }> | null;
  paidRange?: Array<{ amount_cents: number | string }> | null;
  scheduled_send_at?: string | null;
};

function sumPayments(payments: Array<{ amount_cents: number | string; refunded_at?: string | null }> | null): number {
  return receivedOnly(payments).reduce((sum, payment) => sum + Number(payment.amount_cents), 0);
}

function owedCentsFor(state: CustomerInvoiceState, totalCents: number, paidCents: number): number {
  if (state === "paid" || state === "void") return 0;
  return Math.max(totalCents - paidCents, 0);
}

function mapListRow(
  row: ListRow,
  today: string,
  withPaidRange = false,
): CustomerInvoiceListRow {
  const contact = one(row.contact);
  const company = one(row.company);
  const totalCents = Number(row.total_cents);
  const paidCents = sumPayments(row.payments);
  const owedCents = owedCentsFor(row.state, totalCents, paidCents);
  const overdueDays = invoiceOverdueDaysFor(row.state, row.due_date, owedCents, today);
  return {
    id: row.id,
    number: row.number,
    customerName: contact?.name ?? company?.name ?? null,
    companyName: company?.name ?? null,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    currency: row.currency,
    totalCents,
    paidCents,
    owedCents,
    state: row.state,
    stateWords: INVOICE_STATE[row.state],
    pastDue: overdueDays !== null,
    overdueDays,
    contactId: contact?.id ?? null,
    contactEmail: contact?.email?.trim() || null,
    scheduledSendAt: row.scheduled_send_at ?? null,
    ...(withPaidRange ? { paidInRangeCents: sumPayments(row.paidRange ?? null) } : {}),
  };
}

export async function listCustomerInvoices(
  supabase: SupabaseClient,
  tenantId: string,
  today: string,
  options: {
    state?: CustomerInvoiceState;
    companyId?: string;
    contactId?: string;
    page?: number;
    paymentRange?: { from: string; to: string };
    sentWithBalance?: boolean;
    overdueBefore?: string;
    dueFrom?: string;
    search?: string;
  } = {},
): Promise<Result<{ rows: CustomerInvoiceListRow[]; total: number; page: number }>> {
  const page = Math.max(1, options.page ?? 1);
  const from = (page - 1) * INVOICE_PAGE_SIZE;
  const to = from + INVOICE_PAGE_SIZE - 1;

  // A search must see every invoice, not just the page on screen. It reads the
  // same rows the spreadsheet download reads and filters them with the same
  // rule, so the screen and the download can never disagree.
  if (options.search?.trim()) {
    const all = await listCustomerInvoicesForExport(supabase, tenantId, today, {
      state: options.state,
      companyId: options.companyId,
      contactId: options.contactId,
      paymentRange: options.paymentRange,
      sentWithBalance: options.sentWithBalance,
      overdueBefore: options.overdueBefore,
      dueFrom: options.dueFrom,
    });
    if (!all.ok) return all;
    const matches = filterInvoiceRows(all.data, options.search);
    return {
      ok: true,
      data: {
        rows: matches.slice(from, from + INVOICE_PAGE_SIZE),
        total: matches.length,
        page,
      },
    };
  }

  if (options.sentWithBalance) {
    const result = await query<{ rows?: ListRow[]; total?: number | string }>(() =>
      supabase.rpc("customer_invoices_sent_owed_page", {
        p_tenant_id: tenantId,
        p_limit: INVOICE_PAGE_SIZE,
        p_offset: from,
        p_contact_id: options.contactId ?? null,
        p_due_before: options.overdueBefore ?? null,
        p_due_from: options.dueFrom ?? null,
      }),
    );
    if (!result.ok) return result;
    const rows = Array.isArray(result.data?.rows) ? result.data.rows : [];
    return {
      ok: true,
      data: {
        rows: await withRowContacts(
          supabase,
          tenantId,
          rows.map((row) => mapListRow(row, today)),
        ),
        total: Number(result.data?.total ?? 0),
        page,
      },
    };
  }

  const result = await queryPage<ListRow>(async () => {
    const payments = await paymentsEmbed(supabase);
    let request = options.paymentRange
      ? supabase
          .from("customer_invoices")
          .select(
            `id, number, issue_date, due_date, currency, state, total_cents, scheduled_send_at, created_at, contact:contacts(id, name, email), company:companies(name), payments:${payments}, paidRange:customer_invoice_payments!inner(amount_cents, paid_on)`,
            { count: "exact" },
          )
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
      : supabase
          .from("customer_invoices")
          .select(
            `id, number, issue_date, due_date, currency, state, total_cents, scheduled_send_at, created_at, contact:contacts(id, name, email), company:companies(name), payments:${payments}`,
            { count: "exact" },
          )
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
          .is("deleted_at", null);
    if (options.state) request = request.eq("state", options.state);
    if (options.companyId) request = request.eq("company_id", options.companyId);
    if (options.contactId) request = request.eq("contact_id", options.contactId);
    if (options.paymentRange) {
      request = request
        .gte("paidRange.paid_on", options.paymentRange.from)
        .lte("paidRange.paid_on", options.paymentRange.to);
    }
    return request
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to)
      .returns<ListRow[]>();
  });

  if (!result.ok) return result;
  return {
    ok: true,
    data: {
      rows: result.data.rows.map((row) => mapListRow(row, today, Boolean(options.paymentRange))),
      total: result.data.total,
      page,
    },
  };
}

/** Every matching invoice for a spreadsheet download, newest first, in pages. */
export async function listCustomerInvoicesForExport(
  supabase: SupabaseClient,
  tenantId: string,
  today: string,
  options: {
    state?: CustomerInvoiceState;
    companyId?: string;
    contactId?: string;
    paymentRange?: { from: string; to: string };
    sentWithBalance?: boolean;
    overdueBefore?: string;
    dueFrom?: string;
  } = {},
): Promise<Result<CustomerInvoiceListRow[]>> {
  const rows: CustomerInvoiceListRow[] = [];
  let offset = 0;
  let total = Number.POSITIVE_INFINITY;
  if (options.sentWithBalance) {
    const pageSize = 100;
    while (rows.length < total) {
      const result = await query<{ rows?: ListRow[]; total?: number | string }>(() =>
        supabase.rpc("customer_invoices_sent_owed_page", {
          p_tenant_id: tenantId,
          p_limit: pageSize,
          p_offset: offset,
          p_contact_id: options.contactId ?? null,
          p_due_before: options.overdueBefore ?? null,
          p_due_from: options.dueFrom ?? null,
        }),
      );
      if (!result.ok) return result;
      const pageRows = Array.isArray(result.data?.rows) ? result.data.rows : [];
      total = Number(result.data?.total ?? 0);
      rows.push(...pageRows.map((row) => mapListRow(row, today)));
      if (pageRows.length < pageSize) break;
      offset += pageSize;
    }
    return { ok: true, data: rows };
  }

  const pageSize = 1000;
  while (rows.length < total) {
    const result = await queryPage<ListRow>(async () => {
      const payments = await paymentsEmbed(supabase);
      let request = options.paymentRange
        ? supabase
            .from("customer_invoices")
            .select(
              `id, number, issue_date, due_date, currency, state, total_cents, created_at, contact:contacts(id, name, email), company:companies(name), payments:${payments}, paidRange:customer_invoice_payments!inner(amount_cents, paid_on)`,
              { count: "exact" },
            )
            .eq("tenant_id", tenantId)
            .is("deleted_at", null)
        : supabase
            .from("customer_invoices")
            .select(
              `id, number, issue_date, due_date, currency, state, total_cents, created_at, contact:contacts(id, name, email), company:companies(name), payments:${payments}`,
              { count: "exact" },
            )
            .eq("tenant_id", tenantId)
            .is("deleted_at", null);
      if (options.state) request = request.eq("state", options.state);
      if (options.companyId) request = request.eq("company_id", options.companyId);
      if (options.contactId) request = request.eq("contact_id", options.contactId);
      if (options.paymentRange) {
        request = request
          .gte("paidRange.paid_on", options.paymentRange.from)
          .lte("paidRange.paid_on", options.paymentRange.to);
      }
      return request
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + pageSize - 1)
        .returns<ListRow[]>();
    });
    if (!result.ok) return result;
    total = result.data.total;
    rows.push(...result.data.rows.map((row) => mapListRow(row, today, Boolean(options.paymentRange))));
    if (result.data.rows.length < pageSize) break;
    offset += pageSize;
  }
  return { ok: true, data: rows };
}

export async function getCustomerInvoiceSummary(
  supabase: SupabaseClient,
  today: string,
): Promise<Result<CustomerInvoiceSummary>> {
  type SummaryRow = {
    open_count: number | string;
    open_cents: number | string;
    past_due_count: number | string;
  };
  const result = await query<SummaryRow[] | SummaryRow | null>(async () => {
    const { data, error } = await supabase.rpc("customer_invoice_summary", { p_today: today });
    return { data: data as SummaryRow[] | SummaryRow | null, error };
  });
  if (!result.ok) return result;
  const rows = Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];
  const row = rows[0];
  return {
    ok: true,
    data: {
      openCount: Number(row?.open_count ?? 0),
      openCents: Number(row?.open_cents ?? 0),
      pastDueCount: Number(row?.past_due_count ?? 0),
    },
  };
}

type DetailRow = {
  id: string;
  number: string;
  company_id: string | null;
  contact_id: string | null;
  quote_id: string | null;
  issue_date: string;
  due_date: string;
  currency: string;
  note: string | null;
  state: CustomerInvoiceState;
  total_cents: number | string;
  paid_by_payments: boolean | null;
  sent_at: string | null;
  paid_at: string | null;
  voided_at: string | null;
  created_at: string;
  contact: Joined<{ id?: string; name: string | null; email?: string | null }>;
  company: Joined<{ name: string | null }>;
  quote: Joined<{ number: string | null; title: string | null }>;
  lines: Array<{
    id: string;
    description: string;
    quantity: number | string;
    unit_price_cents: number | string;
    amount_cents: number | string;
    position: number;
  }> | null;
  payments: Array<{
    id: string;
    amount_cents: number | string;
    paid_on: string;
    method: InvoicePaymentMethod;
    note: string | null;
    recorded_by: string | null;
    created_at: string;
    refunded_at?: string | null;
    refund_reason?: string | null;
  }> | null;
};

export async function getCustomerInvoice(
  supabase: SupabaseClient,
  tenantId: string,
  id: string,
  today: string,
): Promise<Result<CustomerInvoiceDetail | null>> {
  const paymentColumns = await paymentsEmbed(
    supabase,
    "id, amount_cents, paid_on, method, note, recorded_by, created_at, refund_reason",
  );
  const result = await query<DetailRow | null>(() =>
    supabase
      .from("customer_invoices")
      .select(
        `id, number, company_id, contact_id, quote_id, issue_date, due_date, currency, note, state, total_cents, paid_by_payments, sent_at, paid_at, voided_at, created_at, contact:contacts(id, name, email), company:companies(name), quote:quotes(number, title), lines:customer_invoice_lines(id, description, quantity, unit_price_cents, amount_cents, position), payments:${paymentColumns}`,
      )
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle(),
  );
  if (!result.ok) return result;
  if (!result.data) return { ok: true, data: null };

  const row = result.data;
  const contact = one(row.contact);
  const company = one(row.company);
  const quote = one(row.quote);
  const lines = (row.lines ?? [])
    .map((line) => ({
      id: line.id,
      description: line.description,
      quantity: Number(line.quantity),
      unitPriceCents: Number(line.unit_price_cents),
      amountCents: Number(line.amount_cents),
      position: line.position,
    }))
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  const payments = (row.payments ?? [])
    .map((payment) => ({
      id: payment.id,
      amountCents: Number(payment.amount_cents),
      paidOn: payment.paid_on,
      method: payment.method,
      methodWords: INVOICE_PAYMENT_METHOD_LABEL[payment.method] ?? "Other",
      note: payment.note,
      recordedBy: payment.recorded_by,
      createdAt: payment.created_at,
      refundedOn: payment.refunded_at ?? null,
      refundReason: payment.refund_reason ?? null,
    }))
    .sort(
      (a, b) =>
        b.paidOn.localeCompare(a.paidOn) || b.createdAt.localeCompare(a.createdAt),
    );
  const totalCents = Number(row.total_cents);
  const paidCents = sumPayments(row.payments);
  const owedCents = owedCentsFor(row.state, totalCents, paidCents);
  const overdueDays = invoiceOverdueDaysFor(row.state, row.due_date, owedCents, today);

  return {
    ok: true,
    data: {
      id: row.id,
      number: row.number,
      companyId: row.company_id,
      contactId: row.contact_id,
      contactEmail: one(row.contact)?.email?.trim() || null,
      quoteId: row.quote_id,
      quoteNumber: quote?.number ?? null,
      quoteTitle: quote?.title ?? null,
      contactName: contact?.name ?? null,
      customerName: contact?.name ?? company?.name ?? null,
      companyName: company?.name ?? null,
      issueDate: row.issue_date,
      dueDate: row.due_date,
      currency: row.currency,
      note: row.note,
      state: row.state,
      stateWords: INVOICE_STATE[row.state],
      totalCents,
      paidCents,
      owedCents,
      paidByPayments: Boolean(row.paid_by_payments),
      sentAt: row.sent_at,
      paidAt: row.paid_at,
      voidedAt: row.voided_at,
      createdAt: row.created_at,
      pastDue: overdueDays !== null,
      overdueDays,
      lines,
      payments,
    },
  };
}

export type QuoteInvoice = { id: string; number: string; deposit: boolean };

/**
 * The one invoice already made from a quote, or null when none exists. It says
 * whether that invoice is a deposit, read from its own line in the same read.
 */
export async function getInvoiceForQuote(
  supabase: SupabaseClient,
  tenantId: string,
  quoteId: string,
): Promise<Result<QuoteInvoice | null>> {
  type RawQuoteInvoice = {
    id: string;
    number: string;
    lines: Array<{ description: string }> | null;
  };
  const result = await query<RawQuoteInvoice | null>(() =>
    supabase
      .from("customer_invoices")
      .select("id, number, lines:customer_invoice_lines(description)")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .eq("quote_id", quoteId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle<RawQuoteInvoice>(),
  );
  if (!result.ok) return result;
  if (!result.data) return { ok: true, data: null };
  return {
    ok: true,
    data: {
      id: result.data.id,
      number: result.data.number,
      deposit: (result.data.lines ?? []).some((line) => isDepositInvoiceLine(line.description)),
    },
  };
}

/**
 * A new draft invoice that copies the customer, lines, currency and note of
 * another invoice. Paid state, reminders, sends, scheduled sends and repeats
 * belong to their own rows or columns and stay behind.
 */
export async function copyCustomerInvoice(
  supabase: SupabaseClient,
  tenantId: string,
  invoiceId: string,
  dates: { issueDate: string; dueDate: string },
): Promise<Result<{ id: string; number: string }>> {
  const made = await query<string>(async () => {
    const { data, error } = await supabase.rpc("copy_customer_invoice", {
      p_tenant: tenantId,
      p_invoice: invoiceId,
      p_issue_date: dates.issueDate,
      p_due_date: dates.dueDate,
    });
    return { data: (data as string | null) ?? null, error };
  });
  if (!made.ok) return made;
  if (!made.data) {
    return {
      ok: false,
      error: new AppError("CRM_DATA_FAILED", {
        detail: { stage: "invoice-copy", reason: "no-invoice-id" },
      }),
    };
  }
  const row = await query<{ number: string }[]>(
    () =>
      supabase
        .from("customer_invoices")
        .select("number")
        .eq("tenant_id", tenantId)
        .eq("id", made.data)
        .limit(1),
    "CRM_DATA_FAILED",
  );
  if (!row.ok) return row;
  return { ok: true, data: { id: made.data, number: row.data[0]?.number ?? "" } };
}

export async function createInvoiceFromQuote(
  supabase: SupabaseClient,
  tenantId: string,
  quoteId: string,
  today: string,
): Promise<Result<{ id: string; number: string }>> {
  const dueDate = addDays(today, 14);
  const made = await query<string>(async () => {
    const { data, error } = await supabase.rpc("create_invoice_from_quote", {
      p_tenant: tenantId,
      p_quote: quoteId,
      p_issue_date: today,
      p_due_date: dueDate,
    });
    return { data: (data as string | null) ?? null, error };
  });
  if (!made.ok) return made;
  if (!made.data) {
    return {
      ok: false,
      error: new AppError("CRM_DATA_FAILED", {
        detail: { stage: "invoice-create", reason: "no-invoice-id" },
      }),
    };
  }

  const saved = await query<{ id: string; number: string } | null>(() =>
    supabase
      .from("customer_invoices")
      .select("id, number")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .eq("id", made.data)
      .maybeSingle(),
  );
  if (!saved.ok) return saved;
  if (!saved.data) {
    return {
      ok: false,
      error: new AppError("CRM_DATA_FAILED", {
        detail: { stage: "invoice-read", reason: "invoice-not-readable", invoiceId: made.data },
      }),
    };
  }
  return { ok: true, data: saved.data };
}

type InvoiceTriggerRow = {
  state: CustomerInvoiceState;
  contact_id: string | null;
};

async function readInvoiceTriggerRow(
  supabase: SupabaseClient,
  tenantId: string,
  invoiceId: string,
): Promise<InvoiceTriggerRow | null> {
  const result = await query<InvoiceTriggerRow | null>(() =>
    supabase
      .from("customer_invoices")
      .select("state, contact_id")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .eq("id", invoiceId)
      .maybeSingle<InvoiceTriggerRow>(),
  );
  return result.ok ? result.data : null;
}

async function fireInvoicePaid(
  tenantId: string,
  invoiceId: string,
  previousState: CustomerInvoiceState | null,
  currentState: CustomerInvoiceState | null,
  contactId: string | null,
): Promise<void> {
  if (previousState === "paid" || currentState !== "paid" || !contactId) return;
  await fireAutomationTrigger({
    tenantId,
    triggerType: "invoice_paid",
    sourceRecordId: invoiceId,
    contactId,
  });
}

export async function setCustomerInvoiceState(
  supabase: SupabaseClient,
  tenantId: string,
  invoiceId: string,
  state: "sent" | "paid" | "void",
): Promise<Result<boolean>> {
  const before = state === "paid" ? await readInvoiceTriggerRow(supabase, tenantId, invoiceId) : null;
  const result = await query<boolean>(async () => {
    const { data, error } = await supabase.rpc("set_customer_invoice_state", {
      p_tenant: tenantId,
      p_invoice: invoiceId,
      p_state: state,
    });
    return { data: Boolean(data), error };
  });
  if (!result.ok || !result.data || state !== "paid") return result;
  const after = await readInvoiceTriggerRow(supabase, tenantId, invoiceId);
  await fireInvoicePaid(tenantId, invoiceId, before?.state ?? null, after?.state ?? null, before?.contact_id ?? after?.contact_id ?? null);
  return result;
}

export async function recordCustomerInvoicePayment(
  supabase: SupabaseClient,
  tenantId: string,
  invoiceId: string,
  input: {
    amountCents: number;
    paidOn: string;
    method: InvoicePaymentMethod;
    note?: string | null;
  },
): Promise<Result<{ id: string }>> {
  const before = await readInvoiceTriggerRow(supabase, tenantId, invoiceId);
  const made = await query<string | null>(async () => {
    const { data, error } = await supabase.rpc("record_customer_invoice_payment", {
      p_tenant: tenantId,
      p_invoice: invoiceId,
      p_amount_cents: input.amountCents,
      p_paid_on: input.paidOn,
      p_method: input.method,
      p_note: input.note ?? null,
    });
    return { data: (data as string | null) ?? null, error };
  });
  if (!made.ok) return made;
  if (!made.data) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  const after = await readInvoiceTriggerRow(supabase, tenantId, invoiceId);
  await fireInvoicePaid(tenantId, invoiceId, before?.state ?? null, after?.state ?? null, before?.contact_id ?? after?.contact_id ?? null);
  return { ok: true, data: { id: made.data } };
}

export async function removeCustomerInvoicePayment(
  supabase: SupabaseClient,
  tenantId: string,
  paymentId: string,
): Promise<Result<CustomerInvoiceState>> {
  const removed = await query<string | null>(async () => {
    const { data, error } = await supabase.rpc("remove_customer_invoice_payment", {
      p_tenant: tenantId,
      p_payment: paymentId,
    });
    return { data: (data as string | null) ?? null, error };
  });
  if (!removed.ok) return removed;
  if (
    removed.data !== "draft" &&
    removed.data !== "sent" &&
    removed.data !== "paid" &&
    removed.data !== "void"
  ) {
    return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  }
  return { ok: true, data: removed.data };
}

/**
 * The owed page function returns only a contact name, so the rows it returns
 * pick up the contact id and email in one read, which the reminder action needs.
 */
async function withRowContacts(
  supabase: SupabaseClient,
  tenantId: string,
  rows: CustomerInvoiceListRow[],
): Promise<CustomerInvoiceListRow[]> {
  if (!rows.some((row) => !row.contactId)) return rows;
  const result = await query<Array<{ id: string; contact: Joined<{ id?: string; email?: string | null }> }>>(
    () =>
      supabase
        .from("customer_invoices")
        .select("id, contact:contacts(id, email)")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .in("id", rows.map((row) => row.id)),
  );
  if (!result.ok) return rows;
  const contacts = new Map<string, { id: string; email: string | null }>();
  for (const row of result.data) {
    const contact = one(row.contact);
    if (contact?.id) contacts.set(row.id, { id: contact.id, email: contact.email?.trim() || null });
  }
  return rows.map((row) => {
    const contact = contacts.get(row.id);
    if (!contact) return row;
    return { ...row, contactId: contact.id, contactEmail: contact.email };
  });
}
