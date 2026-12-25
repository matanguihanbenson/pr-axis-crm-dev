import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { addDays } from "@/lib/booking";
import { daysLate } from "@/lib/money-words";
import { query, type Result } from "./result";

export type MoneyInvoiceRow = {
  id: string;
  number: string;
  customerName: string | null;
  owedCents: number;
  dueDate: string;
  daysLate: number;
  href: string;
};

export type MoneyAtAGlance = {
  owedCents: number;
  owedCount: number;
  pastDueCents: number;
  pastDueCount: number;
  paidLast30Cents: number;
  hasInvoices: boolean;
  rows: MoneyInvoiceRow[];
};

export type CompanyMoney = {
  owedCents: number;
  owedCount: number;
  hasInvoices: boolean;
};

type SummaryRow = {
  owed_cents: number | string;
  owed_count: number | string;
  past_due_cents: number | string;
  past_due_count: number | string;
  paid_recent_cents: number | string;
  invoice_count: number | string;
};

type SummaryData = {
  owedCents: number;
  owedCount: number;
  pastDueCents: number;
  pastDueCount: number;
  paidLast30Cents: number;
  hasInvoices: boolean;
};

type MoneyRow = {
  id: string;
  number: string;
  customer_name: string | null;
  owed_cents: number | string;
  due_date: string;
};

async function readMoneySummary(
  supabase: SupabaseClient,
  today: string,
  companyId: string | null,
): Promise<Result<SummaryData>> {
  const paidSince = addDays(today, -29);
  const result = await query<SummaryRow[] | SummaryRow | null>(async () => {
    const { data, error } = await supabase.rpc("customer_invoice_money_summary", {
      p_today: today,
      p_paid_since: paidSince,
      p_company: companyId,
    });
    return { data: data as SummaryRow[] | SummaryRow | null, error };
  });
  if (!result.ok) return result;
  const rows = Array.isArray(result.data) ? result.data : result.data ? [result.data] : [];
  const row = rows[0];
  if (!row) {
    return {
      ok: false,
      error: new AppError("CRM_DATA_FAILED", {
        detail: { reason: "customer_invoice_money_summary returned no row" },
      }),
    };
  }
  return {
    ok: true,
    data: {
      owedCents: Number(row.owed_cents ?? 0),
      owedCount: Number(row.owed_count ?? 0),
      pastDueCents: Number(row.past_due_cents ?? 0),
      pastDueCount: Number(row.past_due_count ?? 0),
      paidLast30Cents: Number(row.paid_recent_cents ?? 0),
      hasInvoices: Number(row.invoice_count ?? 0) > 0,
    },
  };
}

export async function getMoneyAtAGlance(
  supabase: SupabaseClient,
  tenantId: string,
  today: string,
): Promise<Result<MoneyAtAGlance>> {
  const [summary, rowsResult] = await Promise.all([
    readMoneySummary(supabase, today, null),
    query<MoneyRow[]>(async () => {
      const { data, error } = await supabase.rpc("customer_invoice_money_rows", { p_limit: 3 });
      return { data: (data as MoneyRow[] | null) ?? [], error };
    }),
  ]);
  if (!summary.ok) return summary;
  if (!rowsResult.ok) return rowsResult;

  const rows = rowsResult.data.map((row) => ({
    id: row.id,
    number: row.number,
    customerName: row.customer_name,
    owedCents: Number(row.owed_cents),
    dueDate: row.due_date,
    daysLate: daysLate(today, row.due_date),
    href: `/invoices/${row.id}`,
  }));

  return {
    ok: true,
    data: { ...summary.data, rows },
  };
}

export async function getCompanyMoney(
  supabase: SupabaseClient,
  tenantId: string,
  companyId: string,
  today: string,
): Promise<Result<CompanyMoney>> {
  const summary = await readMoneySummary(supabase, today, companyId);
  if (!summary.ok) return summary;
  return {
    ok: true,
    data: {
      owedCents: summary.data.owedCents,
      owedCount: summary.data.owedCount,
      hasInvoices: summary.data.hasInvoices,
    },
  };
}
