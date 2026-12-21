import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "./result";

/**
 * The tracked hours a draft invoice can bill, read straight from
 * `time_entries`. `lib/db/time-entries.ts` belongs to the timer, so this reader
 * is its own, and it never writes a timer row.
 */

export type InvoiceTimeRow = {
  id: string;
  spentOn: string;
  minutes: number;
  note: string | null;
  projectId: string | null;
  projectName: string | null;
  taskTitle: string | null;
  personLabel: string;
  /** True when the row already sits on a draft invoice. */
  onInvoice: boolean;
};

type RawRow = {
  id: string;
  spent_on: string;
  minutes: number | string;
  note: string | null;
  project_id: string | null;
  invoice_id: string | null;
  project: { name: string | null } | { name: string | null }[] | null;
  task: { title: string | null } | { title: string | null }[] | null;
  creator: { full_name: string | null; email: string | null } | Array<{ full_name: string | null; email: string | null }> | null;
};

const SELECT =
  "id, spent_on, minutes, note, project_id, invoice_id, project:projects(name), task:tasks(title), creator:profiles(full_name, email)";

function one<T>(value: T | T[] | null): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/**
 * The logged entries for the invoice's company, or for its contact when the
 * invoice has no company, inside the picked range. A used row is included only
 * when `includeUsed` is on, so hours on a draft are shown once, greyed.
 */
export async function listInvoiceTimeRows(
  supabase: SupabaseClient,
  tenantId: string,
  input: {
    invoiceId: string;
    companyId: string | null;
    contactId: string | null;
    from: string;
    to: string;
    includeUsed: boolean;
  },
): Promise<Result<InvoiceTimeRow[]>> {
  const result = await query<RawRow[]>(() => {
    let request = supabase
      .from("time_entries")
      .select(SELECT)
      .eq("tenant_id", tenantId)
      .not("minutes", "is", null)
      .gte("spent_on", input.from)
      .lte("spent_on", input.to);

    if (input.companyId) request = request.eq("company_id", input.companyId);
    else if (input.contactId) request = request.eq("contact_id", input.contactId);
    else request = request.eq("id", input.invoiceId);

    request = input.includeUsed
      ? request.or(`invoice_id.is.null,invoice_id.eq.${input.invoiceId}`)
      : request.is("invoice_id", null);

    return request
      .order("spent_on", { ascending: false })
      .order("created_at", { ascending: false })
      .returns<RawRow[]>();
  });
  if (!result.ok) return result;

  return {
    ok: true,
    data: result.data.map((row) => {
      const project = one(row.project);
      const task = one(row.task);
      const creator = one(row.creator);
      return {
        id: row.id,
        spentOn: row.spent_on,
        minutes: Math.round(Number(row.minutes ?? 0)),
        note: row.note,
        projectId: row.project_id,
        projectName: project?.name ?? null,
        taskTitle: task?.title ?? null,
        personLabel:
          creator?.full_name?.trim() || creator?.email?.trim() || "Former member",
        onInvoice: Boolean(row.invoice_id),
      };
    }),
  };
}

export type InvoiceBillTarget = {
  id: string;
  state: string;
  companyId: string | null;
  contactId: string | null;
  currency: string | null;
};

export async function readInvoiceBillTarget(
  supabase: SupabaseClient,
  tenantId: string,
  invoiceId: string,
): Promise<Result<InvoiceBillTarget | null>> {
  const result = await query<{
    id: string;
    state: string;
    company_id: string | null;
    contact_id: string | null;
    currency: string | null;
  }>(() =>
    supabase
      .from("customer_invoices")
      .select("id, state, company_id, contact_id, currency")
      .eq("tenant_id", tenantId)
      .eq("id", invoiceId)
      .maybeSingle(),
  );
  if (!result.ok) return result;
  if (!result.data) return { ok: true, data: null };
  return {
    ok: true,
    data: {
      id: result.data.id,
      state: result.data.state,
      companyId: result.data.company_id,
      contactId: result.data.contact_id,
      currency: result.data.currency,
    },
  };
}

/** One transaction: the lines, the marks on the entries, and the new total. */
export async function addInvoiceTime(
  supabase: SupabaseClient,
  invoiceId: string,
  entryIds: string[],
  lines: Array<{ description: string; quantity: number; unitPriceCents: number; amountCents: number }>,
): Promise<Result<{ totalCents: number; marked: number }>> {
  const result = await query<{ total_cents: number | string; marked: number | string }>(() =>
    supabase
      .rpc("invoice_time_add", {
        p_invoice: invoiceId,
        p_entry_ids: entryIds,
        p_lines: lines,
      })
      .single<{ total_cents: number | string; marked: number | string }>(),
  );
  if (!result.ok) return result;
  return {
    ok: true,
    data: {
      totalCents: Math.round(Number(result.data.total_cents ?? 0)),
      marked: Math.round(Number(result.data.marked ?? 0)),
    },
  };
}
