import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "./result";

/**
 * The one read and the one write of the draft invoice editor. The invoice list
 * and the invoice page use `customer-invoices.ts`; this reader adds the saved
 * updated time the editor needs to refuse a stale save.
 */

export type InvoiceEditLine = {
  id: string;
  description: string;
  quantity: number;
  unitPriceCents: number;
  amountCents: number;
  position: number;
};

export type InvoiceEditDraft = {
  id: string;
  number: string;
  state: string;
  currency: string;
  note: string | null;
  issueDate: string;
  dueDate: string;
  updatedAt: string;
  lines: InvoiceEditLine[];
};

type RawDraft = {
  id: string;
  number: string;
  state: string;
  currency: string | null;
  note: string | null;
  issue_date: string;
  due_date: string;
  updated_at: string;
  lines: Array<{
    id: string;
    description: string;
    quantity: number | string;
    unit_price_cents: number | string;
    amount_cents: number | string;
    position: number | string;
  }> | null;
};

export async function readInvoiceDraft(
  supabase: SupabaseClient,
  tenantId: string,
  invoiceId: string,
): Promise<Result<InvoiceEditDraft | null>> {
  const result = await query<RawDraft | null>(() =>
    supabase
      .from("customer_invoices")
      .select(
        "id, number, state, currency, note, issue_date, due_date, updated_at, lines:customer_invoice_lines(id, description, quantity, unit_price_cents, amount_cents, position)",
      )
      .eq("tenant_id", tenantId)
      .eq("id", invoiceId)
      .maybeSingle(),
  );
  if (!result.ok) return result;
  if (!result.data) return { ok: true, data: null };

  const row = result.data;
  return {
    ok: true,
    data: {
      id: row.id,
      number: row.number,
      state: row.state,
      currency: (row.currency ?? "USD").toUpperCase(),
      note: row.note,
      issueDate: row.issue_date,
      dueDate: row.due_date,
      updatedAt: row.updated_at,
      lines: (row.lines ?? [])
        .slice()
        .sort((left, right) => Number(left.position) - Number(right.position))
        .map((line) => ({
          id: line.id,
          description: line.description,
          quantity: Number(line.quantity),
          unitPriceCents: Math.round(Number(line.unit_price_cents)),
          amountCents: Math.round(Number(line.amount_cents)),
          position: Number(line.position),
        })),
    },
  };
}

/** One transaction: the dates, the note, the lines, the total and the entries. */
export async function updateInvoiceDraft(
  supabase: SupabaseClient,
  invoiceId: string,
  input: {
    expectedUpdatedAt: string;
    note: string | null;
    issueDate: string;
    dueDate: string;
    lines: Array<{ description: string; quantity: number; unitPriceCents: number }>;
  },
): Promise<Result<{ totalCents: number; updatedAt: string; released: number }>> {
  const result = await query<{
    total_cents: number | string;
    updated_at: string;
    released: number | string;
  }>(() =>
    supabase
      .rpc("invoice_update_draft", {
        p_invoice: invoiceId,
        p_expected_updated_at: input.expectedUpdatedAt,
        p_note: input.note,
        p_issue_date: input.issueDate,
        p_due_date: input.dueDate,
        p_lines: input.lines,
      })
      .single<{ total_cents: number | string; updated_at: string; released: number | string }>(),
  );
  if (!result.ok) return result;
  return {
    ok: true,
    data: {
      totalCents: Math.round(Number(result.data.total_cents ?? 0)),
      updatedAt: result.data.updated_at,
      released: Math.round(Number(result.data.released ?? 0)),
    },
  };
}
