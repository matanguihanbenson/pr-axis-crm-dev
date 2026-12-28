import { ReceiptText } from "lucide-react";
import { z } from "zod";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ContactFilterChip } from "@/components/shared/ContactFilterChip";
import { DataTable } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { Pagination } from "@/components/shared/Pagination";
import { RowActions } from "@/components/shared/RowActions";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { PlanLimitLine } from "@/components/shared/PlanLimitLine";
import { ReportRangeLine } from "@/components/shared/ReportRangeLine";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { INVOICE_SCHEDULE, scheduledSendLate, scheduledSendLine } from "@/lib/invoice-schedule";
import { Card, CardBody } from "@/components/ui/Card";
import { DownloadCsvButton } from "@/components/client/DownloadCsvButton";
import { InvoiceRecordPaymentButton } from "@/components/client/invoices/InvoiceRecordPaymentButton";
import { InvoiceReminderSendButton } from "@/components/client/invoices/InvoiceReminderSendButton";
import { InvoiceReminderSetting } from "@/components/client/invoices/InvoiceReminderSetting";
import { InvoiceFactsStrip } from "@/components/client/InvoiceFactsStrip";
import { invoiceFacts, invoiceFactsOtherCurrencyWords } from "@/lib/invoice-facts";
import { readInvoiceDueSoon } from "@/lib/db/invoice-facts";
import { parsePaymentDate } from "@/lib/payment-list";
import { addDays } from "@/lib/booking";
import { InvoicesSearch } from "@/components/client/invoices/InvoicesSearch";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import {
  getCustomerInvoiceSummary,
  INVOICE_PAGE_SIZE,
  listCustomerInvoices,
} from "@/lib/db/customer-invoices";
import { getCustomerInvoiceReminderMode } from "@/lib/db/customer-invoice-reminders";
import { getInvoicesStripSummary } from "@/lib/db/invoices-summary";
import { getInvoiceLateBandSummary } from "@/lib/db/reports-owed";
import { readContactFilterName } from "@/lib/db/contact-filter";
import { readPlanLimitLine } from "@/lib/db/limits";
import { todayIn } from "@/lib/db/quotes";
import { reportRange } from "@/lib/db/reports";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import {
  invoiceLateLabel,
  invoiceLateSummaryWords,
  invoiceLateWindow,
  parseInvoiceLateFilter,
  INVOICE_LIST_EMPTY,
  invoiceDueDateLabel,
  invoiceListHref,
  invoiceStripEmptyLine,
  invoiceStripLabel,
  invoiceStripWindow,
  isInvoiceStripFilter,
  parseInvoiceSearch,
  type InvoiceStripFilter,
} from "@/lib/invoice-list";
import {
  INVOICE_EMPTY,
  INVOICE_STATE,
  INVOICE_STATE_TONE,
  INVOICE_STATES,
  invoiceOverdueWords,
  invoiceSummaryWords,
  invoicePaidLineWords,
  invoiceTotalWords,
  type CustomerInvoiceState,
} from "@/lib/invoice-words";
import { listCountLine } from "@/lib/list-count";
import { parseInvoiceReportQuery } from "@/lib/report-links";
import { formatDate } from "@/lib/utils/format";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Invoices" };

const views = ["all", ...INVOICE_STATES] as const;

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{
    state?: string;
    company?: string;
    contact?: string;
    page?: string;
    range?: string;
    filter?: string;
    q?: string;
    dueFrom?: string;
    dueTo?: string;
  }>;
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
  const parsedState = z.enum(views).catch("all").parse(params.state);
  const reportQuery = parseInvoiceReportQuery({ range: params.range, filter: params.filter });
  const report = reportQuery
    ? { ...reportQuery, range: reportRange(reportQuery.key, today, timeZone) }
    : null;
  const stripFilter = !reportQuery && isInvoiceStripFilter(params.filter) ? params.filter : null;
  const lateFilter = !reportQuery ? parseInvoiceLateFilter(params.filter) : null;
  const lateWindow = lateFilter ? invoiceLateWindow(lateFilter, today) : null;
  const stripWindow = invoiceStripWindow(today, timeZone);
  const state =
    report?.filter === "unpaid" || stripFilter === "waiting" || stripFilter === "overdue" || lateFilter
      ? ("sent" as const)
      : stripFilter === "drafts"
        ? ("draft" as const)
        : parsedState;
  const companyId = z.uuid().safeParse(params.company).success ? params.company : undefined;
  const contactId = z.uuid().safeParse(params.contact).success ? params.contact : undefined;
  const page = z.coerce.number().int().positive().max(1000000).catch(1).parse(params.page);
  const query = parseInvoiceSearch(params.q);
  const stateFilter = state === "all" ? undefined : (state as CustomerInvoiceState);
  // A due window narrows the unpaid list to one span of days, from another
  // page's link; both ends are plain days, so a bad one is no filter at all.
  const dueFromDay = parsePaymentDate(params.dueFrom);
  const dueToDay = parsePaymentDate(params.dueTo);
  const dueWindow = dueFromDay && dueToDay ? { from: dueFromDay, before: addDays(dueToDay, 1) } : null;

  // Six independent reads, so the page waits on one round trip, not six.
  const [
    invoices,
    contactName,
    summary,
    stripSummary,
    reminderMode,
    invoiceLimitLine,
    lateSummary,
  ] = await Promise.all([
    listCustomerInvoices(supabase, tenant.id, today, {
      state: stateFilter,
      companyId,
      contactId,
      page,
      paymentRange:
        report?.filter === "payments"
          ? { from: report.range.from, to: report.range.to }
          : stripFilter === "paid-month"
            ? { from: stripWindow.monthStart, to: stripWindow.paidMonthEnd }
            : undefined,
      sentWithBalance:
        report?.filter === "unpaid" ||
        stripFilter === "waiting" ||
        stripFilter === "overdue" ||
        lateFilter ||
        dueWindow
          ? true
          : undefined,
      overdueBefore: dueWindow
        ? dueWindow.before
        : lateWindow
          ? lateWindow.dueBefore
          : stripFilter === "overdue"
            ? today
            : undefined,
      dueFrom: dueWindow?.from ?? lateWindow?.dueFrom ?? undefined,
      search: query || undefined,
    }),
    readContactFilterName(supabase, tenant.id, contactId),
    getCustomerInvoiceSummary(supabase, today),
    getInvoicesStripSummary(supabase, tenant.id, { today, timeZone }),
    getCustomerInvoiceReminderMode(supabase, tenant.id),
    readPlanLimitLine(supabase, tenant.id, "invoices_month"),
    lateFilter
      ? getInvoiceLateBandSummary(supabase, tenant.id, lateFilter, { today })
      : Promise.resolve(null),
  ]);
  if (!invoices.ok) {
    return (
      <PanelError
        failure={await logPageFailure(invoices.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  if (!contactName.ok) {
    return (
      <PanelError
        failure={await logPageFailure(contactName.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  if (!summary.ok) {
    return (
      <PanelError
        failure={await logPageFailure(summary.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  if (!stripSummary.ok) {
    return (
      <PanelError
        failure={await logPageFailure(stripSummary.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  if (!reminderMode.ok) {
    return (
      <PanelError
        failure={await logPageFailure(reminderMode.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  if (lateSummary && !lateSummary.ok) {
    return (
      <PanelError
        failure={await logPageFailure(lateSummary.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  const invoiceCurrency = tenant.currency_code ?? null;
  const dueSoon = await readInvoiceDueSoon(
    supabase,
    tenant.id,
    invoiceCurrency,
    today,
    addDays(today, 7),
  );
  if (!dueSoon.ok) {
    return (
      <PanelError
        failure={await logPageFailure(dueSoon.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  const dueSoonCents = dueSoon.data.cents;
  const factsOtherCurrencies = [
    ...new Set([
      ...dueSoon.data.otherCurrencies,
      ...stripSummary.data.overdueTotals
        .map((row) => row.currency)
        .filter((code) => code !== (invoiceCurrency ?? "USD").toUpperCase()),
    ]),
  ].toSorted();
  const canWrite = can(role, "settings.write");
  const stripLabel = stripFilter ? invoiceStripLabel(stripFilter) : null;
  const stripEmpty = stripFilter ? invoiceStripEmptyLine(stripFilter) : null;
  const clearStripHref = invoiceListHref({ query, state: parsedState, companyId, contactId });

  const visibleInvoices = invoices.data.rows;
  const searching = Boolean(query);
  const total = invoices.data.total;
  const pages = Math.ceil(total / INVOICE_PAGE_SIZE);
  const countLine = listCountLine({
    shown: total,
    total,
    one: "invoice",
    many: "invoices",
  });
  const hrefFor = (options: {
    nextState: typeof state | "all";
    nextCompanyId?: string;
    nextContactId?: string;
    nextQuery?: string;
    page?: number;
    report?: typeof report;
    strip?: string | null;
  }) => {
    const nextReport = options.report === undefined ? report : options.report;
    return invoiceListHref({
      query: options.nextQuery ?? query,
      state: options.nextState,
      companyId: options.nextCompanyId,
      contactId: options.nextContactId === undefined ? contactId : options.nextContactId,
      range: nextReport?.slug,
      filter: nextReport?.filter ?? options.strip ?? undefined,
      page: options.page,
    });
  };
  const href = (index: number) =>
    hrefFor({
      nextState: stripFilter || lateFilter ? parsedState : state,
      nextCompanyId: companyId,
      page: index,
      strip: stripFilter ?? lateFilter,
    });
  if (page > 1 && page > pages) redirect(href(Math.max(1, pages)));

  const viewItems = views.map((value) => ({
    value,
    label: value === "all" ? "All" : INVOICE_STATE[value],
    href: hrefFor({ nextState: value, nextCompanyId: companyId, report: null }),
    isActive: value === state,
  }));
  const hasFilter =
    state !== "all" ||
    Boolean(companyId) ||
    Boolean(contactId) ||
    Boolean(report) ||
    Boolean(stripFilter) ||
    Boolean(lateFilter);
  const listState = stripFilter || lateFilter ? parsedState : state;
  const listFilter = report?.filter ?? stripFilter ?? lateFilter ?? undefined;
  const clearContactHref = invoiceListHref({
    query,
    state: listState,
    companyId,
    range: report?.slug,
    filter: listFilter,
  });
  const clearCompanyHref = invoiceListHref({
    query,
    state: listState,
    contactId,
    range: report?.slug,
    filter: listFilter,
  });
  const clearReportHref = invoiceListHref({ query, state: listState, companyId, contactId });
  const emptyTitle = searching
    ? INVOICE_LIST_EMPTY.search
    : contactId
      ? INVOICE_LIST_EMPTY.contact
      : stripEmpty
        ? stripEmpty
        : hasFilter
          ? "No matching invoices"
          : "No invoices yet";
  const emptyDescription = searching
    ? "Try another invoice number or customer name, or clear the search."
    : contactId
      ? "Open all invoices to see every invoice."
      : stripFilter
        ? "No invoice matches this filter. Press the filter again to clear it."
        : hasFilter
          ? INVOICE_EMPTY.filtered
          : INVOICE_EMPTY.list;

  return (
    <>
      <PageHeader
        title="Invoices"
        description="What you have billed your customers, and where each invoice stands."
        actions={
          <div className="flex items-center gap-2">
            {companyId ? (
              <Button href={clearCompanyHref} variant="ghost" size="sm">
                Clear company
              </Button>
            ) : null}
            <Button href="/invoices/repeats" variant="secondary" size="sm">
              Repeat
            </Button>
            <Button href="/quotes" variant="secondary" size="sm">
              Quotes
            </Button>
          </div>
        }
      />
      <div className="space-y-4">
      <InvoiceFactsStrip
        facts={invoiceFacts({
          waitingCount: stripSummary.data.waitingCount,
          waitingCents:
            stripSummary.data.waitingTotals.find(
              (row) => row.currency === (tenant.currency_code ?? "USD").toUpperCase(),
            )?.cents ?? 0,
          lateCount: stripSummary.data.overdueCount,
          lateCents:
            stripSummary.data.overdueTotals.find(
              (row) => row.currency === (tenant.currency_code ?? "USD").toUpperCase(),
            )?.cents ?? 0,
          dueSoonCents,
          paidCents:
            stripSummary.data.paidMonthTotals.find(
              (row) => row.currency === (tenant.currency_code ?? "USD").toUpperCase(),
            )?.cents ?? 0,
          draftCount: stripSummary.data.draftCount,
          currency: tenant.currency_code ?? null,
          q: query,
        })}
        otherLine={invoiceFactsOtherCurrencyWords(factsOtherCurrencies)}
      />
      {stripFilter && stripLabel ? (
        <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink">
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
      {lateFilter ? (
        <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink">
          <span>
            Showing: <span className="font-semibold">{invoiceLateLabel(lateFilter)}</span>
          </span>
          <span className="text-muted">Press a strip filter to change it, or</span>
          <Link
            href={clearStripHref}
            className="inline-flex min-h-11 items-center px-1 text-accent underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            clear the filter
          </Link>
        </p>
      ) : null}
      {lateSummary?.ok && lateSummary.data.count > 0 && !companyId && !contactId && !searching ? (
        <p className="text-sm tabular-nums text-ink">
          {invoiceLateSummaryWords(
            lateSummary.data.count,
            lateSummary.data.owedCents,
            tenant.currency_code ?? null,
          )}
        </p>
      ) : null}
      {report ? (
        <ReportRangeLine
          title={report.range.title}
          clearHref={clearReportHref}
          filter={{
            label: report.filter === "payments" ? "Payments in range" : "Sent with a balance",
            href: clearReportHref,
          }}
        />
      ) : null}
      <InvoiceReminderSetting
        mode={reminderMode.data}
        canWrite={canWrite}
        lateCount={summary.data.pastDueCount}
      />
      <Card>
        <header className="space-y-3 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 max-sm:[&>nav]:grid max-sm:[&>nav]:w-full max-sm:[&>nav]:grid-cols-3">
            <ViewSwitcher label="Invoice status" items={viewItems} />
            <DownloadCsvButton
              kind="invoices"
              params={{
                state: listState,
                q: query || undefined,
                company: companyId,
                contact: contactId,
                range: report?.slug,
                filter: listFilter,
              }}
            />
          </div>
          {contactId ? (
            <ContactFilterChip name={contactName.data} clearHref={clearContactHref} />
          ) : null}
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
            <InvoicesSearch
              query={query}
              state={listState}
              companyId={companyId}
              contactId={contactId}
              range={report?.slug}
              filter={listFilter}
            />
            <div className="space-y-1 sm:text-right">
              <p role="status" aria-live="polite" className="text-sm font-medium tabular-nums text-ink">
                {countLine}
                <span className="font-normal text-muted"> · Newest first</span>
              </p>
              <p className="text-xs tabular-nums text-muted">
                {companyId ? (
                  "Showing invoices for this company."
                ) : (
                  invoiceSummaryWords(
                    summary.data.openCount,
                    summary.data.openCents,
                    summary.data.pastDueCount,
                    tenant.currency_code ?? null,
                  )
                )}
              </p>
            </div>
          </div>
        </header>
        {invoiceLimitLine ? (
          <div className="border-t border-hairline px-4 py-2">
            <PlanLimitLine line={invoiceLimitLine} />
          </div>
        ) : null}
        <CardBody flush className="border-t border-hairline">
          {visibleInvoices.length === 0 ? (
            <EmptyState
              icon={ReceiptText}
              title={emptyTitle}
              headingLevel={2}
              description={emptyDescription}
              action={
                searching || hasFilter ? (
                  <Button href="/invoices">All invoices</Button>
                ) : (
                  <Button href="/quotes?status=accepted">Accepted quotes</Button>
                )
              }
            />
          ) : (
            <DataTable
              embedded
              rowHref={(invoice) => `/invoices/${invoice.id}`}
              rows={visibleInvoices}
              getRowKey={(invoice) => invoice.id}
              actions={(invoice) => (
                <RowActions
                  name={invoice.number}
                  items={[
                    canWrite && invoice.state === "sent" && invoice.owedCents > 0
                      ? {
                          label: "Record payment",
                          icon: "complete",
                          control: (
                            <InvoiceRecordPaymentButton
                              invoiceId={invoice.id}
                              state={invoice.state}
                              currency={invoice.currency}
                              owedCents={invoice.owedCents}
                              today={today}
                              canWrite={canWrite}
                              variant="row"
                            />
                          ),
                        }
                      : null,
                    canWrite &&
                    invoice.state === "sent" &&
                    invoice.owedCents > 0 &&
                    invoice.overdueDays !== null &&
                    invoice.overdueDays > 0
                      ? {
                          label: "Send a reminder",
                          icon: "mail",
                          control: (
                            <InvoiceReminderSendButton
                              invoiceId={invoice.id}
                              canWrite={canWrite}
                              canRemind
                              contactId={invoice.contactId}
                              contactEmail={invoice.contactEmail}
                              currency={invoice.currency}
                              owedCents={invoice.owedCents}
                              timeZone={timeZone}
                              variant="row"
                            />
                          ),
                        }
                      : null,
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
                    <span className="flex flex-col">
                      <Link
                        href={`/invoices/${invoice.id}`}
                        className="inline-flex min-h-11 items-center font-medium tabular-nums text-ink underline-offset-2 hover:underline focus-visible:underline"
                      >
                        {invoice.number}
                      </Link>
                      {invoice.state === "draft" && invoice.scheduledSendAt ? (
                        <span className="text-xs text-muted">
                          {scheduledSendLine(invoice.scheduledSendAt, new Date(), timeZone)}
                        </span>
                      ) : null}
                      {invoice.state === "draft" &&
                      scheduledSendLate(invoice.scheduledSendAt ?? null, new Date()) ? (
                        <span className="text-xs text-danger">{INVOICE_SCHEDULE.late}</span>
                      ) : null}
                    </span>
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
                      <span>{invoiceDueDateLabel(invoice.dueDate, timeZone)}</span>
                      {invoice.overdueDays !== null ? (
                        <span className="text-xs text-danger">
                          {invoiceOverdueWords(invoice.overdueDays)}
                        </span>
                      ) : null}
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
                  render: (invoice) => {
                    const paidLine = invoicePaidLineWords({
                      totalCents: invoice.totalCents,
                      paidCents: invoice.paidCents,
                      owedCents: invoice.owedCents,
                      currency: invoice.currency,
                      businessCurrency: tenant.currency_code ?? null,
                      isPaid: invoice.state === "paid",
                    });
                    return (
                      <>
                        <span className="block">{invoiceTotalWords(invoice.owedCents, invoice.currency)}</span>
                        {paidLine ? (
                          <span className="mt-0.5 block text-xs font-normal text-muted">{paidLine}</span>
                        ) : null}
                      </>
                    );
                  },
                },
                {
                  key: "status",
                  header: "Status",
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
      </div>
    </>
  );
}
