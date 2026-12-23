import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { ExpensesPanel } from "@/components/client/expenses/ExpensesPanel";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { listExpenseMonthTotals, listExpenseTotals, listExpenses } from "@/lib/db/expenses";
import { todayIn } from "@/lib/db/quotes";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import {
  EXPENSE_PAGE_SIZE,
  EXPENSE_PICKER_LIMIT,
  expenseMonthTotalCents,
  expenseTopCategories,
  previousMonth,
} from "@/lib/expenses";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Expenses" };

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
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
  const zoom = await Promise.all([
    listExpenses(supabase, tenant.id, { page, pageSize: EXPENSE_PAGE_SIZE }),
    listExpenseMonthTotals(supabase, tenant.id),
    listExpenseTotals(supabase, tenant.id),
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
  const [expenses, summary, totals, projects, contacts] = zoom;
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

  const currency = tenant.currency_code ?? "USD";
  const today = todayIn(tenant.timezone ?? "Asia/Manila");
  const thisMonth = today.slice(0, 7);
  const lastMonth = previousMonth(thisMonth);
  const pages = Math.max(1, Math.ceil(expenses.data.total / EXPENSE_PAGE_SIZE));
  if (page > 1 && page > pages) redirect(`/expenses?page=${pages}`);

  return (
    <>
      <PageHeader
        title="Expenses"
        description="What you paid out, so every job shows what it really earned."
      />
      <ExpensesPanel
        canWrite={can(role, "settings.write")}
        rows={expenses.data.rows}
        total={expenses.data.total}
        page={page}
        pages={pages}
        currency={currency}
        today={today}
        summary={{
          thisMonthCents: expenseMonthTotalCents(summary.data, thisMonth, currency),
          lastMonthCents: expenseMonthTotalCents(summary.data, lastMonth, currency),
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
      />
    </>
  );
}
