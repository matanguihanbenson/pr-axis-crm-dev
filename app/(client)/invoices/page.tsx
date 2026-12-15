import { ReceiptText } from "lucide-react";
import { z } from "zod";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DataTable } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { Pagination } from "@/components/shared/Pagination";
import { RowActions } from "@/components/shared/RowActions";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import {
  getCustomerInvoiceSummary,
  INVOICE_PAGE_SIZE,
  listCustomerInvoices,
} from "@/lib/db/customer-invoices";
import { todayIn } from "@/lib/db/quotes";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import {
  INVOICE_EMPTY,
  INVOICE_STATE,
  INVOICE_STATE_TONE,
  INVOICE_STATES,
  invoiceSummaryWords,
  invoiceTotalWords,
  type CustomerInvoiceState,
} from "@/lib/invoice-words";
import { formatDate } from "@/lib/utils/format";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Invoices" };

const views = ["all", ...INVOICE_STATES] as const;

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; page?: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) {
    const failure = await logPageFailure(
      session.error instanceof AppError ? session.error : new AppError("CRM_PAGE_LOAD_FAILED"),
      { module: "quotes" },
    );
    return <PageError failure={failure} />;
  }

  const { tenant, role } = session.data;
  if (!isClientRole(role)) notFound();
  await requireFeatureEnabled(tenant.id, "core_crm", "quotes");

  const supabase = await getServerSupabase();
  if (!supabase) {
    return (
      <PanelError
        failure={await logPageFailure(new AppError("CRM_CONFIG_MISSING"), {
          tenantId: tenant.id,
          module: "quotes",
        })}
      />
    );
  }

  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = todayIn(timeZone);
  const params = await searchParams;
  const state = z.enum(views).catch("all").parse(params.state);
  const page = z.coerce.number().int().positive().max(1000000).catch(1).parse(params.page);
  const stateFilter = state === "all" ? undefined : (state as CustomerInvoiceState);

  const invoices = await listCustomerInvoices(supabase, tenant.id, today, {
    state: stateFilter,
    page,
  });
  if (!invoices.ok) {
    return (
      <PanelError
        failure={await logPageFailure(invoices.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  const summary = await getCustomerInvoiceSummary(supabase, today);
  if (!summary.ok) {
    return (
      <PanelError
        failure={await logPageFailure(summary.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }

  const total = invoices.data.total;
  const pages = Math.ceil(total / INVOICE_PAGE_SIZE);
  const href = (index: number) =>
    state === "all" ? `/invoices?page=${index}` : `/invoices?state=${state}&page=${index}`;
  if (page > 1 && page > pages) redirect(href(Math.max(1, pages)));

  const viewItems = views.map((value) => ({
    value,
    label: value === "all" ? "All" : INVOICE_STATE[value],
    href: value === "all" ? "/invoices" : `/invoices?state=${value}`,
    isActive: value === state,
  }));

  return (
    <>
      <PageHeader
        title="Invoices"
        description="What you have billed your customers, and where each invoice stands."
        actions={
          <Button href="/quotes" variant="secondary" size="sm">
            Quotes
          </Button>
        }
      />
      <Card>
        <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 max-sm:[&>nav]:grid max-sm:[&>nav]:w-full max-sm:[&>nav]:grid-cols-3">
          <ViewSwitcher label="Invoice state" items={viewItems} />
          <p className="text-xs tabular-nums text-muted">
            {invoiceSummaryWords(
              summary.data.openCount,
              summary.data.openCents,
              summary.data.pastDueCount,
              tenant.currency_code ?? null,
            )}
          </p>
        </header>
        <CardBody flush className="border-t border-hairline">
          {invoices.data.rows.length === 0 ? (
            <EmptyState
              icon={ReceiptText}
              title={state === "all" ? "No invoices yet" : "No matching invoices"}
              headingLevel={2}
              description={state === "all" ? INVOICE_EMPTY.list : INVOICE_EMPTY.filtered}
              action={
                state === "all" ? (
                  <Button href="/quotes?status=accepted">Accepted quotes</Button>
                ) : (
                  <Button href="/invoices">All invoices</Button>
                )
              }
            />
          ) : (
            <DataTable
              embedded
              rowHref={(invoice) => `/invoices/${invoice.id}`}
              rows={invoices.data.rows}
              getRowKey={(invoice) => invoice.id}
              actions={(invoice) => (
                <RowActions
                  name={invoice.number}
                  items={[
                    { label: "Open invoice", icon: "view", href: `/invoices/${invoice.id}` },
                    { label: "Copy invoice number", icon: "copy", copyText: invoice.number },
                  ]}
                />
              )}
              columns={[
                {
                  key: "number",
                  header: "Number",
                  render: (invoice) => (
                    <Link
                      href={`/invoices/${invoice.id}`}
                      className="inline-flex min-h-11 items-center font-medium tabular-nums text-ink underline-offset-2 hover:underline focus-visible:underline sm:min-h-0"
                    >
                      {invoice.number}
                    </Link>
                  ),
                },
                {
                  key: "customer",
                  header: "Customer",
                  className: "text-muted wrap-anywhere",
                  render: (invoice) => (
                    <span className="flex flex-col">
                      <span>{invoice.customerName ?? "No customer"}</span>
                      {invoice.companyName && invoice.companyName !== invoice.customerName ? (
                        <span className="text-xs">{invoice.companyName}</span>
                      ) : null}
                    </span>
                  ),
                },
                {
                  key: "issueDate",
                  header: "Issue day",
                  className: "text-muted tabular-nums",
                  render: (invoice) => formatDate(invoice.issueDate, "UTC"),
                },
                {
                  key: "dueDate",
                  header: "Due day",
                  className: "text-muted tabular-nums",
                  render: (invoice) => (
                    <span className="flex flex-col">
                      <span>{formatDate(invoice.dueDate, "UTC")}</span>
                      {invoice.pastDue ? <span className="text-xs text-danger">Past due</span> : null}
                    </span>
                  ),
                },
                {
                  key: "total",
                  header: "Total",
                  numeric: true,
                  className: "font-medium tabular-nums text-ink wrap-anywhere",
                  render: (invoice) => invoiceTotalWords(invoice.totalCents, invoice.currency),
                },
                {
                  key: "owed",
                  header: "Still owed",
                  numeric: true,
                  className: "font-medium tabular-nums text-ink wrap-anywhere",
                  render: (invoice) => invoiceTotalWords(invoice.owedCents, invoice.currency),
                },
                {
                  key: "state",
                  header: "State",
                  render: (invoice) => (
                    <Badge tone={INVOICE_STATE_TONE[invoice.state]}>{invoice.stateWords}</Badge>
                  ),
                },
              ]}
            />
          )}
        </CardBody>
        {pages > 1 && (
          <footer className="flex justify-center border-t border-hairline py-3 text-xs">
            <Pagination page={page} pages={pages} href={href} />
          </footer>
        )}
      </Card>
    </>
  );
}
