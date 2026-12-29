import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { ExpenseCategory, ExpenseRepeatRule } from "@/lib/expenses";
import { billRepeatNextDate } from "@/lib/expenses";
import { expenseStripMonths, type ExpenseStripFilter } from "@/lib/expense-list";
import { AppError } from "@/lib/errors";
import { escapeLikePattern } from "@/lib/utils/postgrest";
import { query, type Result } from "./result";

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

type ExpenseRow = {
  id: string;
  spent_on: string;
  paid_to: string;
  amount_cents: number | string;
  currency: string;
  category: ExpenseCategory;
  project_id: string | null;
  contact_id: string | null;
  note: string | null;
  receipt_key: string | null;
  receipt_name: string | null;
  repeat_rule: ExpenseRepeatRule;
  repeat_anchor: string | null;
  repeat_index: number | null;
  repeat_stopped_at: string | null;
  repeat_paused_at: string | null;
  repeat_source_id: string | null;
  paid_on: string | null;
  project: Joined<{ name: string }>;
  contact: Joined<{ name: string }>;
};

export type Expense = {
  id: string;
  spentOn: string;
  paidTo: string;
  amountCents: number;
  currency: string;
  category: ExpenseCategory;
  projectId: string | null;
  contactId: string | null;
  projectName: string | null;
  contactName: string | null;
  note: string | null;
  receiptKey: string | null;
  receiptName: string | null;
  repeatRule: ExpenseRepeatRule;
  repeatAnchor: string | null;
  repeatIndex: number;
  repeatStoppedAt: string | null;
  repeatPausedAt: string | null;
  repeatSourceId: string | null;
  paidOn: string | null;
};

/** One repeating bill on the Expenses card. */
export type BillRepeat = {
  id: string;
  paidTo: string;
  amountCents: number;
  currency: string;
  rule: ExpenseRepeatRule;
  nextDate: string;
  paused: boolean;
};

const EXPENSE_SELECT =
  "id, spent_on, paid_on, paid_to, amount_cents, currency, category, project_id, contact_id, note, receipt_key, receipt_name, repeat_rule, repeat_anchor, repeat_index, repeat_stopped_at, repeat_paused_at, repeat_source_id, project:projects(name), contact:contacts(name)";

function mapExpense(row: ExpenseRow): Expense {
  return {
    id: row.id,
    spentOn: row.spent_on,
    paidTo: row.paid_to,
    amountCents: Number(row.amount_cents),
    currency: row.currency,
    category: row.category,
    projectId: row.project_id,
    contactId: row.contact_id,
    projectName: one(row.project)?.name ?? null,
    contactName: one(row.contact)?.name ?? null,
    note: row.note,
    receiptKey: row.receipt_key,
    receiptName: row.receipt_name,
    repeatRule: row.repeat_rule ?? "none",
    repeatAnchor: row.repeat_anchor ?? null,
    repeatIndex: Number(row.repeat_index ?? 0),
    repeatStoppedAt: row.repeat_stopped_at ?? null,
    repeatPausedAt: row.repeat_paused_at ?? null,
    repeatSourceId: row.repeat_source_id ?? null,
    paidOn: row.paid_on ?? null,
  };
}

/** One page of expenses, newest first, with the full count for the pager. */
export async function listExpenses(
  supabase: SupabaseClient,
  tenantId: string,
  options: {
    page: number;
    pageSize: number;
    projectId?: string;
    filter?: ExpenseStripFilter;
    category?: string;
    search?: string;
    today?: string;
    /** The first and last day of a stretch, both included. */
    spentFrom?: string;
    spentTo?: string;
  },
): Promise<Result<{ rows: Expense[]; total: number }>> {
  const page = Math.max(1, Math.floor(options.page));
  const pageSize = Math.max(1, Math.floor(options.pageSize));
  const from = (page - 1) * pageSize;

  const result = await query<{ rows: ExpenseRow[]; total: number }>(async () => {
    let request = supabase
      .from("expenses")
      .select(EXPENSE_SELECT, { count: "exact" })
      .eq("tenant_id", tenantId);
    if (options.projectId) request = request.eq("project_id", options.projectId);
    // Spending is paid bills only; the one filter that shows everything also
    // shows the bills still waiting to be paid.
    if (options.filter !== "paid-and-unpaid") request = request.not("paid_on", "is", null);
    if (options.category !== undefined) request = request.eq("category", options.category);
    if (options.spentFrom) request = request.gte("spent_on", options.spentFrom);
    if (options.spentTo) request = request.lte("spent_on", options.spentTo);
    if (options.search?.trim()) {
      const needle = escapeLikePattern(options.search.trim());
      request = request.or(`paid_to.ilike.%${needle}%,note.ilike.%${needle}%`);
    }
    if (options.filter) {
      const months = expenseStripMonths(options.today ?? new Date().toISOString().slice(0, 10));
      if (options.filter === "this-month") {
        request = request
          .gte("spent_on", months.thisMonthStart)
          .lt("spent_on", months.nextMonthStart);
      } else if (options.filter === "last-month") {
        request = request
          .gte("spent_on", months.lastMonthStart)
          .lt("spent_on", months.thisMonthStart);
      } else if (options.filter === "missing-receipt") {
        request = request.is("receipt_key", null);
      } else if (options.filter === "recurring") {
        request = request
          .neq("repeat_rule", "none")
          .is("repeat_stopped_at", null)
          .is("repeat_source_id", null);
      }
    }
    const { data, error, count } = await request
      .order("spent_on", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + pageSize - 1);
    return { data: data ? { rows: data as ExpenseRow[], total: count ?? 0 } : null, error };
  });
  if (!result.ok) return result;
  return { ok: true, data: { rows: result.data.rows.map(mapExpense), total: result.data.total } };
}

/**
 * The whole-set total of every expense, one line per currency, summed by the
 * database. The list total must not be the total of the page in view.
 */
export async function listExpenseTotals(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<Array<{ currency: string; totalCents: number }>>> {
  const rows = await query<Array<{ currency: string; total_cents: number | string }>>(() =>
    supabase
      .from("expense_totals")
      .select("currency, total_cents")
      .eq("tenant_id", tenantId),
  );
  if (!rows.ok) return rows;
  return {
    ok: true,
    data: rows.data.map((row) => ({
      currency: row.currency,
      totalCents: Number(row.total_cents ?? 0),
    })),
  };
}

/**
 * The month and category totals of every expense, summed by the database. The
 * month cards used to read 2000 rows and a bigger business saw a number that
 * was quietly short.
 */
export async function listExpenseMonthTotals(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<
  Result<
    Array<{
      spentOn: string;
      category: ExpenseCategory;
      currency: string;
      amountCents: number;
      rowCount: number;
    }>
  >
> {
  const rows = await query<
    Array<{
      month_start: string;
      category: ExpenseCategory;
      currency: string;
      total_cents: number | string;
      row_count: number | string;
    }>
  >(() =>
    supabase
      .from("expense_month_category_totals")
      .select("month_start, category, currency, total_cents, row_count")
      .eq("tenant_id", tenantId),
  );
  if (!rows.ok) return rows;
  return {
    ok: true,
    data: rows.data.map((row) => ({
      spentOn: row.month_start,
      category: row.category,
      currency: row.currency,
      amountCents: Number(row.total_cents ?? 0),
      rowCount: Number(row.row_count ?? 0),
    })),
  };
}

/** Whole-set total of expenses with no receipt attached, one line per currency. */
export async function listExpenseMissingReceiptTotals(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<Array<{ currency: string; totalCents: number; rowCount: number }>>> {
  const rows = await query<
    Array<{ currency: string; total_cents: number | string; row_count: number | string }>
  >(() =>
    supabase
      .from("expense_missing_receipt_totals")
      .select("currency, total_cents, row_count")
      .eq("tenant_id", tenantId),
  );
  if (!rows.ok) return rows;
  return {
    ok: true,
    data: rows.data.map((row) => ({
      currency: row.currency,
      totalCents: Number(row.total_cents ?? 0),
      rowCount: Number(row.row_count ?? 0),
    })),
  };
}

/** The active monthly repeat rules per currency, counted and summed by the database. */
export async function listExpenseRepeatRules(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<Array<{ currency: string; ruleCount: number; monthlyCents: number }>>> {
  const rows = await query<
    Array<{ currency: string; rule_count: number | string; monthly_cents: number | string }>
  >(() =>
    supabase
      .from("expense_repeat_totals")
      .select("currency, rule_count, monthly_cents")
      .eq("tenant_id", tenantId),
  );
  if (!rows.ok) return rows;
  return {
    ok: true,
    data: rows.data.map((row) => ({
      currency: row.currency,
      ruleCount: Number(row.rule_count ?? 0),
      monthlyCents: Number(row.monthly_cents ?? 0),
    })),
  };
}

/**
 * The active repeating bills and the next day each one will add a bill. The
 * runs are read by id too, so a bill already placed for a future day keeps that
 * day out of the card's next date.
 */
export async function listBillRepeats(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<BillRepeat[]>> {
  const rows = await query<
    Array<{
      id: string;
      paid_to: string;
      amount_cents: number | string;
      currency: string;
      repeat_rule: ExpenseRepeatRule;
      repeat_anchor: string | null;
      repeat_index: number | null;
      repeat_paused_at: string | null;
      spent_on: string;
    }>
  >(() =>
    supabase
      .from("expenses")
      .select(
        "id, paid_to, amount_cents, currency, repeat_rule, repeat_anchor, repeat_index, repeat_paused_at, spent_on",
      )
      .eq("tenant_id", tenantId)
      .neq("repeat_rule", "none")
      .is("repeat_source_id", null)
      .is("repeat_stopped_at", null)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(200),
  );
  if (!rows.ok) return rows;
  if (rows.data.length === 0) return { ok: true, data: [] };

  const ids = rows.data.map((row) => row.id);
  const runs = await query<Array<{ expense_id: string; period_date: string }>>(() =>
    supabase
      .from("expense_repeat_runs")
      .select("expense_id, period_date")
      .eq("tenant_id", tenantId)
      .in("expense_id", ids),
  );
  if (!runs.ok) return runs;

  const made = new Map<string, string[]>();
  for (const run of runs.data) {
    const list = made.get(run.expense_id);
    if (list) list.push(run.period_date);
    else made.set(run.expense_id, [run.period_date]);
  }

  const bills: BillRepeat[] = [];
  for (const row of rows.data) {
    const nextDate = billRepeatNextDate(
      row.repeat_anchor ?? row.spent_on,
      row.repeat_rule,
      Number(row.repeat_index ?? 0),
      made.get(row.id) ?? [],
    );
    if (!nextDate) continue;
    bills.push({
      id: row.id,
      paidTo: row.paid_to,
      amountCents: Number(row.amount_cents),
      currency: row.currency,
      rule: row.repeat_rule,
      nextDate,
      paused: row.repeat_paused_at !== null,
    });
  }
  return { ok: true, data: bills };
}

/** Pause or resume one repeating bill. A resume skips the days it was paused. */
export async function setExpenseRepeatPaused(
  supabase: SupabaseClient,
  tenantId: string,
  expenseId: string,
  input: { paused: boolean; anchor?: string; index?: number },
): Promise<Result<null>> {
  const patch: Record<string, unknown> = {
    repeat_paused_at: input.paused ? new Date().toISOString() : null,
  };
  if (input.anchor !== undefined) patch.repeat_anchor = input.anchor;
  if (input.index !== undefined) patch.repeat_index = Math.max(0, Math.trunc(input.index));
  const saved = await query<{ id: string }[]>(() =>
    supabase
      .from("expenses")
      .update(patch)
      .eq("tenant_id", tenantId)
      .eq("id", expenseId)
      .select("id"),
  );
  if (!saved.ok) return saved;
  if (saved.data.length === 0) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  return { ok: true, data: null };
}

/**
 * Every expense of one business, one page of the database at a time, for the
 * export. It stops on the first short page, so no row is silently left out.
 */
export async function listAllExpenses(
  supabase: SupabaseClient,
  tenantId: string,
  pageSize = 1000,
  options: { includeUnpaid?: boolean } = {},
): Promise<Result<Expense[]>> {
  const size = Math.max(1, Math.min(1000, Math.floor(pageSize)));
  const rows: Expense[] = [];
  for (let from = 0; ; from += size) {
    const page = await query<ExpenseRow[]>(() => {
      let request = supabase
        .from("expenses")
        .select(EXPENSE_SELECT)
        .eq("tenant_id", tenantId);
      if (!options.includeUnpaid) request = request.not("paid_on", "is", null);
      return request
        .order("spent_on", { ascending: false })
        .order("id", { ascending: false })
        .range(from, from + size - 1);
    });
    if (!page.ok) return page;
    rows.push(...page.data.map(mapExpense));
    if (page.data.length < size) return { ok: true, data: rows };
  }
}

export async function createExpense(
  supabase: SupabaseClient,
  tenantId: string,
  userId: string | null,
  input: {
    spentOn: string;
    paidTo: string;
    amountCents: number;
    currency: string;
    category: ExpenseCategory;
    projectId: string | null;
    contactId: string | null;
    note: string | null;
    repeatRule: ExpenseRepeatRule;
    repeatAnchor?: string | null;
    today: string;
  },
): Promise<Result<{ id: string }>> {
  const made = await query<{ id: string } | null>(() =>
    supabase
      .from("expenses")
      .insert({
        tenant_id: tenantId,
        spent_on: input.spentOn,
        // A bill entered for a later day is not money spent yet.
        paid_on: input.spentOn <= input.today ? input.spentOn : null,
        paid_to: input.paidTo,
        amount_cents: input.amountCents,
        currency: input.currency,
        category: input.category,
        project_id: input.projectId,
        contact_id: input.contactId,
        note: input.note,
        repeat_rule: input.repeatRule,
        repeat_anchor:
          input.repeatRule === "none" ? null : (input.repeatAnchor ?? input.spentOn),
        created_by: userId,
      })
      .select("id")
      .maybeSingle<{ id: string }>(),
  );
  if (!made.ok) return made;
  if (!made.data) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  return { ok: true, data: made.data };
}

export async function saveExpenseReceipt(
  supabase: SupabaseClient,
  tenantId: string,
  expenseId: string,
  receipt: { key: string; name: string },
): Promise<Result<null>> {
  const saved = await query<{ id: string }[]>(() =>
    supabase
      .from("expenses")
      .update({ receipt_key: receipt.key, receipt_name: receipt.name })
      .eq("tenant_id", tenantId)
      .eq("id", expenseId)
      .select("id"),
  );
  if (!saved.ok) return saved;
  if (saved.data.length === 0) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  return { ok: true, data: null };
}

/** Stop or restart one repeat. A restart continues after today, never backfills. */
export async function setExpenseRepeatState(
  supabase: SupabaseClient,
  tenantId: string,
  expenseId: string,
  input: { stopped: boolean; anchor: string; index: number },
): Promise<Result<null>> {
  const saved = await query<{ id: string }[]>(() =>
    supabase
      .from("expenses")
      .update({
        repeat_stopped_at: input.stopped ? new Date().toISOString() : null,
        repeat_anchor: input.anchor,
        repeat_index: Math.max(0, Math.trunc(input.index)),
      })
      .eq("tenant_id", tenantId)
      .eq("id", expenseId)
      .select("id"),
  );
  if (!saved.ok) return saved;
  if (saved.data.length === 0) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  return { ok: true, data: null };
}

export async function findExpense(
  supabase: SupabaseClient,
  tenantId: string,
  expenseId: string,
): Promise<Result<Expense | null>> {
  const found = await query<ExpenseRow | null>(() =>
    supabase
      .from("expenses")
      .select(EXPENSE_SELECT)
      .eq("tenant_id", tenantId)
      .eq("id", expenseId)
      .maybeSingle<ExpenseRow>(),
  );
  if (!found.ok) return found;
  return { ok: true, data: found.data ? mapExpense(found.data) : null };
}

export async function updateExpense(
  supabase: SupabaseClient,
  tenantId: string,
  expenseId: string,
  input: {
    spentOn: string;
    paidTo: string;
    amountCents: number;
    currency: string;
    category: ExpenseCategory;
    projectId: string | null;
    contactId: string | null;
    note: string | null;
    repeatRule: ExpenseRepeatRule;
    repeatAnchor: string | null;
    repeatIndex: number;
    repeatStoppedAt: string | null;
  },
): Promise<Result<null>> {
  const saved = await query<{ id: string }[]>(() =>
    supabase
      .from("expenses")
      .update({
        spent_on: input.spentOn,
        paid_to: input.paidTo,
        amount_cents: input.amountCents,
        currency: input.currency,
        category: input.category,
        project_id: input.projectId,
        contact_id: input.contactId,
        note: input.note,
        repeat_rule: input.repeatRule,
        repeat_anchor: input.repeatAnchor,
        repeat_index: input.repeatIndex,
        repeat_stopped_at: input.repeatStoppedAt,
      })
      .eq("tenant_id", tenantId)
      .eq("id", expenseId)
      .select("id"),
  );
  if (!saved.ok) return saved;
  if (saved.data.length === 0) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  return { ok: true, data: null };
}

export async function deleteExpense(
  supabase: SupabaseClient,
  tenantId: string,
  expenseId: string,
): Promise<Result<{ receiptKey: string | null }>> {
  const removed = await query<Array<{ receipt_key: string | null }>>(() =>
    supabase
      .from("expenses")
      .delete()
      .eq("tenant_id", tenantId)
      .eq("id", expenseId)
      .select("receipt_key"),
  );
  if (!removed.ok) return removed;
  const row = removed.data[0];
  if (!row) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  return { ok: true, data: { receiptKey: row.receipt_key } };
}

/** Bills with no paid day: entered for a later day and not paid yet. */
export async function listUnpaidBills(
  supabase: SupabaseClient,
  tenantId: string,
  today: string,
): Promise<Result<Expense[]>> {
  const rows = await query<ExpenseRow[]>(() =>
    supabase
      .from("expenses")
      .select(EXPENSE_SELECT)
      .eq("tenant_id", tenantId)
      .is("paid_on", null)
      .order("spent_on", { ascending: true })
      .order("id", { ascending: true }),
  );
  if (!rows.ok) return rows;
  return { ok: true, data: rows.data.map(mapExpense) };
}

/**
 * Paying a bill stamps today as its paid day and leaves its due day alone, so a
 * bill paid late still says the day it was due. A paid bill is left as it is.
 */
export async function markExpensePaid(
  supabase: SupabaseClient,
  tenantId: string,
  expenseId: string,
  today: string,
): Promise<Result<null>> {
  const paid = await query<{ id: string }[]>(() =>
    supabase
      .from("expenses")
      .update({ paid_on: today })
      .eq("tenant_id", tenantId)
      .eq("id", expenseId)
      .is("paid_on", null)
      .select("id"),
  );
  if (!paid.ok) return paid;
  if (paid.data.length === 0) {
    return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  }
  return { ok: true, data: null };
}
