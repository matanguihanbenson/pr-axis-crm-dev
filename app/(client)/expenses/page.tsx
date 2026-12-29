import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { ExpenseListSummary } from "@/components/client/expenses/ExpenseListSummary";
import { ExpenseShapeCard } from "@/components/client/expenses/ExpenseShapeCard";
import { ExpensesPanel } from "@/components/client/expenses/ExpensesPanel";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import {
  findExpense,
  listBillRepeats,
  listExpenseMonthTotals,
  listExpenseMissingReceiptTotals,
  listExpenseRepeatRules,
  listExpenseTotals,
  listExpenses,
  listUnpaidBills,
} from "@/lib/db/expenses";
import { UnpaidBillsCard } from "@/components/client/expenses/UnpaidBillsCard";
import { RepeatBillsCard } from "@/components/client/expenses/RepeatBillsCard";
import { unpaidBillName } from "@/lib/unpaid-bills";
import { todayIn } from "@/lib/db/quotes";
import {
  categoryLabel,
  expenseShape,
  expenseShapeMonth,
  type ExpenseShapeRange,
} from "@/lib/expense-shape";
import { keptCompareWords } from "@/lib/report-kept";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import {
  EXPENSE_PAGE_SIZE,
  EXPENSE_PICKER_LIMIT,
  expenseTopCategories,
} from "@/lib/expenses";
import {
  EXPENSE_STRIP_FILTERS,
  expenseListHref,
  expenseStripEmptyLine,
  expenseStripLabel,
  expenseStripSummary,
  type ExpenseStripFilter,
} from "@/lib/expense-list";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { getServerSupabase } from "@/lib/supabase/server";
import {
  SPENDING_STRETCH_LABEL,
  isSpendingStretch,
  spendingMonths,
  type SpendingStretch,
} from "@/lib/report-spending";

export const metadata: Metadata = { title: "Expenses" };
export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    filter?: string;
    expense?: string;
    range?: string;
    category?: string;
    q?: string;
    repeat?: string;
  }>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "expenses" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireFeatureEnabled(tenant.id, "expenses", "expenses");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return (
      <PanelError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId: tenant.id,
          module: "expenses",
        })}
      />
    );
  }

  const params = await searchParams;
  const page = z.coerce.number().int().positive().max(100000).catch(1).parse(params.page);
  const filter = (EXPENSE_STRIP_FILTERS as readonly string[]).includes(params.filter ?? "")
    ? (params.filter as ExpenseStripFilter)
    : null;
  const expenseId = z.uuid().safeParse(params.expense).success ? (params.expense as string) : null;
  const range: ExpenseShapeRange = params.range === "last_month" ? "last_month" : "this_month";
  const searchQuery =
    typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const categoryKey =
    typeof params.category === "string" && params.category.trim()
      ? params.category.trim().toLowerCase().slice(0, 60)
      : null;
  const currency = tenant.currency_code ?? "USD";
  const today = todayIn(tenant.timezone ?? "Asia/Manila");
  // A Reports row opens this page filtered to a category and a stretch.
  const stretch: SpendingStretch | null = isSpendingStretch(params.range) ? params.range : null;
  const stretchMonths = stretch ? spendingMonths(today, stretch) : null;
  const spentFrom = stretchMonths ? `${stretchMonths.months[0]}-01` : undefined;
  const spentTo = stretch ? today : undefined;
  const zoom = await Promise.all([
    listExpenses(supabase, tenant.id, {
      page,
      pageSize: EXPENSE_PAGE_SIZE,
      filter: filter ?? undefined,
      category: categoryKey ?? undefined,
      search: searchQuery || undefined,
      today,
      spentFrom,
      spentTo,
    }),
    listExpenseMonthTotals(supabase, tenant.id),
    listExpenseTotals(supabase, tenant.id),
    listExpenseMissingReceiptTotals(supabase, tenant.id),
    listExpenseRepeatRules(supabase, tenant.id),
    listUnpaidBills(supabase, tenant.id, today),
    listBillRepeats(supabase, tenant.id),
    supabase
      .from("projects")
      .select("id, name", { count: "exact" })
      .eq("tenant_id", tenant.id)
      .order("name", { ascending: true })
      .limit(EXPENSE_PICKER_LIMIT),
    supabase
      .from("contacts")
      .select("id, name", { count: "exact" })
      .eq("tenant_id", tenant.id)
      .is("deleted_at", null)
      .order("name", { ascending: true })
      .limit(EXPENSE_PICKER_LIMIT),
  ]);
  const [expenses, summary, totals, missing, repeats, unpaid, billRepeats, projects, contacts] =
    zoom;
  if (!expenses.ok) {
    return (
      <PanelError
        failure={await logPageFailure(expenses.error, { tenantId: tenant.id, module: "expenses" })}
      />
    );
  }
  if (!summary.ok) {
    return (
      <PanelError
        failure={await logPageFailure(summary.error, { tenantId: tenant.id, module: "expenses" })}
      />
    );
  }
  if (!totals.ok) {
    return (
      <PanelError
        failure={await logPageFailure(totals.error, { tenantId: tenant.id, module: "expenses" })}
      />
    );
  }
  if (!missing.ok) {
    return (
      <PanelError
        failure={await logPageFailure(missing.error, { tenantId: tenant.id, module: "expenses" })}
      />
    );
  }
  if (!repeats.ok) {
    return (
      <PanelError
        failure={await logPageFailure(repeats.error, { tenantId: tenant.id, module: "expenses" })}
      />
    );
  }

  if (!unpaid.ok) {
    await logPageFailure(unpaid.error, { tenantId: tenant.id, module: "expenses" });
  }
  if (!billRepeats.ok) {
    await logPageFailure(billRepeats.error, { tenantId: tenant.id, module: "expenses" });
  }
  const canWrite = can(role, "settings.write");
  const repeatStart = params.repeat === "monthly";
  const unpaidBills = unpaid.ok
    ? unpaid.data.map((bill) => ({
        id: bill.id,
        name: unpaidBillName(bill),
        cents: bill.amountCents,
        currency: bill.currency,
        day: bill.spentOn,
      }))
    : [];
  const thisMonth = today.slice(0, 7);
  const pages = Math.max(1, Math.ceil(expenses.data.total / EXPENSE_PAGE_SIZE));
  if (page > 1 && page > pages) redirect(expenseListHref({ filter, page: pages }));
  const opened = expenseId ? await findExpense(supabase, tenant.id, expenseId) : null;
  const initialExpense = opened?.ok ? opened.data : null;
  const stripSummary = expenseStripSummary({
    monthRows: summary.data,
    missingReceiptRows: missing.data,
    repeatRows: repeats.data,
    today,
    currency,
    unpaidRows: unpaidBills.map((bill) => ({ currency: bill.currency, amountCents: bill.cents })),
  });
  const shapeMonth = expenseShapeMonth(today, range);
  const shape = expenseShape(summary.data, { month: shapeMonth, currency: tenant.currency_code ?? null });
  const lastMonthShape =
    range === "this_month"
      ? expenseShape(summary.data, {
          month: expenseShapeMonth(today, "last_month"),
          currency: tenant.currency_code ?? null,
        })
      : null;
  const compareWords =
    range === "this_month" && lastMonthShape && lastMonthShape.totalCents > 0
      ? keptCompareWords(shape.totalCents, lastMonthShape.totalCents, tenant.currency_code ?? null)
      : null;
  const stripLabel = filter ? expenseStripLabel(filter) : null;
  const stripEmpty = filter ? expenseStripEmptyLine(filter) : null;
  const clearStripHref = expenseListHref({});

  return (
    <>
      <PageHeader
        title="Expenses"
        description="What you paid out, so every job shows what it really earned."
      />
      <div className="space-y-4">
        {searchQuery ? (
          <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink">
            <span>
              Showing: <span className="font-semibold">{searchQuery}</span>
            </span>
            <Link
              href={`/expenses${range === "last_month" ? "?range=last_month" : ""}`}
              className="inline-flex min-h-11 items-center px-1 text-accent underline-offset-2 hover:underline"
            >
              clear the search
            </Link>
          </p>
        ) : null}
        {!stretch || stretch === "this_month" ? (
          <ExpenseShapeCard shape={shape} currency={tenant.currency_code ?? null} range={range} compareWords={compareWords} />
        ) : null}
        {categoryKey ? (
          <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink">
            <span>
              Showing: <span className="font-semibold">{categoryLabel(categoryKey)}</span>
            </span>
            <Link
              href={`/expenses${range === "last_month" ? "?range=last_month" : ""}`}
              className="inline-flex min-h-11 items-center px-1 text-accent underline-offset-2 hover:underline"
            >
              clear the category
            </Link>
          </p>
        ) : null}
        {stretch ? (
          <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink">
            <span>
              Showing: <span className="font-semibold">{SPENDING_STRETCH_LABEL[stretch]}</span>
            </span>
            <Link
              href={categoryKey ? `/expenses?category=${encodeURIComponent(categoryKey)}` : "/expenses"}
              className="inline-flex min-h-11 items-center px-1 text-accent underline-offset-2 hover:underline"
            >
              clear the stretch
            </Link>
          </p>
        ) : null}
        <UnpaidBillsCard
          bills={unpaidBills}
          currency={tenant.currency_code ?? null}
          canWrite={canWrite}
          today={today}
        />
        {canWrite ? (
          <RepeatBillsCard
            bills={billRepeats.ok ? billRepeats.data : []}
            today={today}
            canWrite={canWrite}
          />
        ) : null}
        <ExpenseListSummary
          summary={stripSummary}
          currency={currency}
          activeFilter={filter}
        />
        {filter && stripLabel ? (
          <p
            role="status"
            className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink"
          >
            <span>
              Showing: <span className="font-semibold">{stripLabel}</span>
            </span>
            <span className="text-muted">Press the filter again to clear it, or</span>
            <Link
              href={clearStripHref}
              className="inline-flex min-h-11 items-center px-1 text-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              clear the filter
            </Link>
          </p>
        ) : null}
        <ExpensesPanel
          canWrite={canWrite}
          rows={expenses.data.rows}
          total={expenses.data.total}
          page={page}
          pages={pages}
          currency={currency}
          today={today}
          filter={filter}
          emptyLine={stripEmpty ?? undefined}
          summary={{
            top: expenseTopCategories(summary.data, thisMonth, currency),
          }}
          projects={(projects.data ?? []).map((row) => ({ id: row.id, label: row.name }))}
          contacts={(contacts.data ?? []).map((row) => ({ id: row.id, label: row.name }))}
          projectsTotal={projects.count ?? (projects.data ?? []).length}
          contactsTotal={contacts.count ?? (contacts.data ?? []).length}
          totalsLine={invoiceMoneyWords(
            totals.data.find((row) => row.currency === currency)?.totalCents ?? 0,
            currency,
          )}
          initialExpense={initialExpense}
          initialRepeat={repeatStart}
        />
      </div>
    </>
  );
}
