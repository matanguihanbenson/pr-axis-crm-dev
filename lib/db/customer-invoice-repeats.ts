import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import type {
  InvoiceRepeatFrequency,
  InvoiceRepeatMode,
  InvoiceRepeatState,
} from "@/lib/invoice-repeats";
import { query, type Result } from "./result";

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

type RepeatRow = {
  id: string;
  source_invoice_id: string | null;
  contact_id: string | null;
  company_id: string | null;
  customer_name: string;
  frequency: InvoiceRepeatFrequency;
  interval_weeks: number | string | null;
  first_date: string;
  next_date: string;
  state: InvoiceRepeatState;
  mode: InvoiceRepeatMode | null;
  copies_made: number | string;
  ends_after: number | string | null;
  paused_reason: string | null;
  currency: string;
  note: string | null;
  total_cents: number | string;
  created_at: string;
  updated_at: string;
  stopped_at: string | null;
  invoice: Joined<{ number: string | null }>;
};

export type CustomerInvoiceRepeat = {
  id: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  contactId: string | null;
  companyId: string | null;
  customerName: string;
  frequency: InvoiceRepeatFrequency;
  intervalWeeks: number;
  firstDate: string;
  nextDate: string;
  state: InvoiceRepeatState;
  mode: InvoiceRepeatMode;
  copiesMade: number;
  endsAfter: number | null;
  pausedReason: string | null;
  currency: string;
  note: string | null;
  totalCents: number;
  createdAt: string;
  updatedAt: string;
  stoppedAt: string | null;
};

type RepeatRunRow = {
  repeat_id: string;
  period_date: string;
  invoice_id: string | null;
  delivered_at: string | null;
  delivery_error: string | null;
  created_at: string;
  invoice: Joined<{ number: string | null }>;
};

export type CustomerInvoiceRepeatRun = {
  repeatId: string;
  periodDate: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  deliveredAt: string | null;
  deliveryError: string | null;
  createdAt: string;
};

/**
 * The newest run of each repeat on the page. One read for the rows shown, and a
 * repeat that never ran has no row at all.
 */
export async function listRepeatLastRuns(
  supabase: SupabaseClient,
  tenantId: string,
  repeatIds: string[],
): Promise<Result<CustomerInvoiceRepeatRun[]>> {
  if (repeatIds.length === 0) return { ok: true, data: [] };
  const result = await query<RepeatRunRow[]>(() =>
    supabase
      .from("customer_invoice_repeat_runs")
      .select(
        "repeat_id, period_date, invoice_id, delivered_at, delivery_error, created_at, invoice:customer_invoices(number)",
      )
      .eq("tenant_id", tenantId)
      .in("repeat_id", repeatIds)
      .order("period_date", { ascending: false })
      .order("id", { ascending: false })
      .limit(Math.min(repeatIds.length * 4, 200)),
  );
  if (!result.ok) return result;
  return {
    ok: true,
    data: (result.data ?? []).map((row) => ({
      repeatId: row.repeat_id,
      periodDate: row.period_date,
      invoiceId: row.invoice_id,
      invoiceNumber: one(row.invoice)?.number ?? null,
      deliveredAt: row.delivered_at,
      deliveryError: row.delivery_error,
      createdAt: row.created_at,
    })),
  };
}

const REPEAT_SELECT =
  "id, source_invoice_id, contact_id, company_id, customer_name, frequency, interval_weeks, first_date, next_date, state, mode, copies_made, ends_after, paused_reason, currency, note, total_cents, created_at, updated_at, stopped_at, invoice:customer_invoices(number)";

function mapRepeat(row: RepeatRow): CustomerInvoiceRepeat {
  return {
    id: row.id,
    invoiceId: row.source_invoice_id,
    invoiceNumber: one(row.invoice)?.number ?? null,
    contactId: row.contact_id,
    companyId: row.company_id,
    customerName: row.customer_name,
    frequency: row.frequency,
    intervalWeeks: Number(row.interval_weeks ?? 1),
    firstDate: row.first_date,
    nextDate: row.next_date,
    state: row.state,
    mode: row.mode === "send" ? "send" : "draft",
    copiesMade: Number(row.copies_made ?? 0),
    endsAfter: row.ends_after === null ? null : Number(row.ends_after),
    pausedReason: row.paused_reason,
    currency: row.currency,
    note: row.note,
    totalCents: Number(row.total_cents),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    stoppedAt: row.stopped_at,
  };
}

export async function listCustomerInvoiceRepeats(
  supabase: SupabaseClient,
  tenantId: string,
  filter: { invoiceId?: string; contactId?: string; companyId?: string } = {},
): Promise<Result<CustomerInvoiceRepeat[]>> {
  const result = await query<RepeatRow[]>(() => {
    let request = supabase
      .from("customer_invoice_repeats")
      .select(REPEAT_SELECT)
      .eq("tenant_id", tenantId);
    if (filter.invoiceId) request = request.eq("source_invoice_id", filter.invoiceId);
    if (filter.contactId) request = request.eq("contact_id", filter.contactId);
    if (filter.companyId) request = request.eq("company_id", filter.companyId);
    return request.order("created_at", { ascending: false }).order("id", { ascending: false });
  });
  if (!result.ok) return result;
  return { ok: true, data: (result.data ?? []).map(mapRepeat) };
}

export async function findCustomerInvoiceRepeat(
  supabase: SupabaseClient,
  tenantId: string,
  repeatId: string,
): Promise<Result<CustomerInvoiceRepeat | null>> {
  const result = await query<RepeatRow | null>(() =>
    supabase
      .from("customer_invoice_repeats")
      .select(REPEAT_SELECT)
      .eq("tenant_id", tenantId)
      .eq("id", repeatId)
      .maybeSingle(),
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data ? mapRepeat(result.data) : null };
}

export async function createCustomerInvoiceRepeat(
  supabase: SupabaseClient,
  tenantId: string,
  invoiceId: string,
  input: {
    frequency: InvoiceRepeatFrequency;
    firstDate: string;
    endsAfter?: number | null;
    intervalWeeks?: number;
    mode?: InvoiceRepeatMode;
  },
): Promise<Result<{ id: string }>> {
  const made = await query<string | null>(async () => {
    const { data, error } = await supabase.rpc("create_customer_invoice_repeat", {
      p_tenant: tenantId,
      p_invoice: invoiceId,
      p_frequency: input.frequency,
      p_first_date: input.firstDate,
      p_ends_after: input.endsAfter ?? null,
      p_interval_weeks: input.intervalWeeks ?? 1,
      p_mode: input.mode ?? "draft",
    });
    return { data: (data as string | null) ?? null, error };
  });
  if (!made.ok) return made;
  if (!made.data) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  return { ok: true, data: { id: made.data } };
}

export async function setCustomerInvoiceRepeatState(
  supabase: SupabaseClient,
  tenantId: string,
  repeatId: string,
  state: InvoiceRepeatState,
  today: string,
): Promise<Result<CustomerInvoiceRepeat | null>> {
  const changed = await query<boolean>(async () => {
    const { data, error } = await supabase.rpc("set_customer_invoice_repeat_state", {
      p_tenant: tenantId,
      p_repeat: repeatId,
      p_state: state,
      p_today: today,
    });
    return { data: Boolean(data), error };
  });
  if (!changed.ok) return changed;
  if (!changed.data) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  return findCustomerInvoiceRepeat(supabase, tenantId, repeatId);
}
