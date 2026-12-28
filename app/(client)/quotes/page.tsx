import { FileText, Plus } from "lucide-react";
import { z } from "zod";
import { ContactFilterChip } from "@/components/shared/ContactFilterChip";
import { EmptyState } from "@/components/shared/EmptyState";
import { Pagination } from "@/components/shared/Pagination";
import { RowActions } from "@/components/shared/RowActions";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { DataTable } from "@/components/shared/DataTable";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { QuoteFollowUpButton } from "@/components/client/quotes/QuoteFollowUpButton";
import { QuoteTemplatesPicker } from "@/components/client/quotes/QuoteTemplatesPicker";
import { listQuoteTemplates } from "@/lib/db/quote-templates";
import { CopyQuoteButton } from "@/components/client/quotes/CopyQuoteButton";
import { InvoiceFactsStrip } from "@/components/client/InvoiceFactsStrip";
import { quoteFacts, quoteFactsOtherCurrencyWords } from "@/lib/quote-facts";
import { readQuoteFacts } from "@/lib/db/quote-facts";
import { QuotesSearch } from "@/components/client/quotes/QuotesSearch";
import { DownloadCsvButton } from "@/components/client/DownloadCsvButton";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { readContactFilterName } from "@/lib/db/contact-filter";
import { listQuoteSummaryRows, listQuotes, todayIn, QUOTE_PAGE_SIZE } from "@/lib/db/quotes";
import {
  QUOTE_COPY,
  QUOTE_EMPTY,
  QUOTE_NUDGE,
  QUOTE_STATUS,
  QUOTE_STATUS_TONE,
  quoteChasedWords,
  quoteNudgeChip,
  quoteTotalWords,
  quoteWaitingWords,
} from "@/lib/quotes-words";
import {
  QUOTE_LIST_EMPTY,
  QUOTE_STRIP_FILTERS,
  quoteListDateLabel,
  quoteListHref,
  quoteOrder,
  QUOTE_ORDERS,
  QUOTE_ORDER_LABEL,
  quoteListSummary,
  quoteStripEmptyLine,
  quoteStripLabel,
  type QuoteStripFilter,
} from "@/lib/quote-list";
import { listCountLine } from "@/lib/list-count";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";
import { platformFromAddress } from "@/lib/mail/test-message";
import { quoteFollowUpPreview } from "@/lib/quotes-words";

export const metadata: Metadata = { title: "Quotes" };

const views = ["all", "draft", "sent", "accepted", "declined", "expired"] as const;
const statuses = [...views, "nudge", ...QUOTE_STRIP_FILTERS] as const;

export default async function QuotesPage({ searchParams }: {
  searchParams: Promise<{ status?: string; page?: string; company?: string; contact?: string; q?: string; order?: string }>;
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
  const status = z.enum(statuses).catch("all").parse(params.status);
  const page = z.coerce.number().int().positive().max(1000000).catch(1).parse(params.page);
  const companyId = z.string().uuid().optional().catch(() => undefined).parse(params.company);
  const contactId = z.uuid().safeParse(params.contact).success ? params.contact : undefined;
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const order = quoteOrder(params.order);
  const [quotes, summaryRows, contactName] = await Promise.all([
    listQuotes(supabase, tenant.id, today, {
      page,
      status: status === "all" ? undefined : status,
      timeZone,
      companyId,
      contactId,
      search: query || undefined,
    }),
    listQuoteSummaryRows(supabase, tenant.id, today, { timeZone, companyId, contactId }),
    readContactFilterName(supabase, tenant.id, contactId),
  ]);
  if (!quotes.ok) {
    return (
      <PanelError
        failure={await logPageFailure(quotes.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  if (!summaryRows.ok) {
    return (
      <PanelError
        failure={await logPageFailure(summaryRows.error, { tenantId: tenant.id, module: "quotes" })}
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

  const total = quotes.total ?? 0;
  const allTotal = quotes.allTotal ?? total;
  const pages = Math.ceil(total / QUOTE_PAGE_SIZE);
  const href = (index: number) =>
    quoteListHref({ query, status, companyId, contactId, page: index, order });
  if (page > 1 && page > pages) redirect(href(Math.max(1, pages)));
  const currency = tenant.currency_code ?? null;
  const quoteFactRead = await readQuoteFacts(supabase, tenant.id, { today, timeZone, currency });
  const quoteFactData = quoteFactRead.ok ? quoteFactRead.data : null;
  const businessCode = (currency ?? "USD").toUpperCase();
  const waitingCents =
    quoteFactData?.awaiting.find((row) => row.currency === businessCode)?.cents ?? 0;
  const waitingCount = quoteFactData ? quoteFactData.waitingQuotes : 0;
  const summary = quoteListSummary(summaryRows.data, { today, timeZone });
  const hasQuotes = allTotal > 0;
  const stripFilter = (QUOTE_STRIP_FILTERS as readonly string[]).includes(status)
    ? (status as QuoteStripFilter)
    : null;
  const stripLabel = stripFilter ? quoteStripLabel(stripFilter) : null;
  const stripEmpty = stripFilter ? quoteStripEmptyLine(stripFilter) : null;
  const canWrite = can(role, "settings.write");
  const templates = canWrite ? await listQuoteTemplates(supabase, tenant.id) : null;
  const mailReady = Boolean(platformFromAddress());
  const nudgeChip = quoteNudgeChip(quotes.nudgeCount ?? 0);
  const viewHref = (value: string) =>
    quoteListHref({ query, status: value, companyId, contactId, order });
  const orderItems = QUOTE_ORDERS.map((value) => ({
    value,
    label: QUOTE_ORDER_LABEL[value],
    href: quoteListHref({ query, status, companyId, contactId, order: value }),
    isActive: order === value,
  }));
  const listRows =
    order === "newest"
      ? quotes.data
      : [...quotes.data].sort((left, right) =>
          order === "biggest"
            ? right.totalCents - left.totalCents
            : left.createdAt.localeCompare(right.createdAt),
        );
  const clearContactHref = quoteListHref({ query, status, companyId });
  const searching = Boolean(query);
  const clearStripHref = quoteListHref({ query, companyId, contactId });
  const viewItems = [
    ...views.map((value) => ({
      value,
      label: value === "all" ? "All" : QUOTE_STATUS[value],
      href: viewHref(value),
      isActive: value === status,
    })),
    ...(nudgeChip
      ? [{
          value: "nudge",
          label: nudgeChip,
          href: viewHref("nudge"),
          isActive: status === "nudge",
        }]
      : []),
  ];

  return (
    <>
      <PageHeader
        title="Quotes"
        description={companyId ? "Quotes for this company." : "What you have priced, and where each quote stands."}
        actions={
          canWrite ? (
            <div className="flex flex-wrap items-center gap-2">
              <QuoteTemplatesPicker templates={templates?.ok ? templates.data : []} />
              <Button href="/quotes/new" variant="primary" size="sm" icon={<Plus aria-hidden />}>
                New quote
              </Button>
            </div>
          ) : undefined
        }
      />
      <div className="space-y-4">
        <InvoiceFactsStrip
          facts={
            quoteFactData
              ? quoteFacts({
                  waitingCount,
                  waitingCents,
                  acceptedMonthCount: quoteFactData.acceptedCount,
                  sentMonthCount: quoteFactData.sentCount,
                  acceptedMonthCents: quoteFactData.acceptedCents,
                  draftCount: quoteFactData.draftCount,
                  currency,
                  q: query,
                })
              : []
          }
          otherLine={
            quoteFactData ? quoteFactsOtherCurrencyWords(quoteFactData.otherCurrencies) : null
          }
        />
        {stripFilter && stripLabel ? (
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
        <Card>
        <header className="space-y-3 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 max-sm:[&>nav]:grid max-sm:[&>nav]:w-full max-sm:[&>nav]:grid-cols-3">
            <ViewSwitcher label="Quote status" items={viewItems} />
            <DownloadCsvButton
              kind="quotes"
              params={{
                status: status === "all" ? undefined : status,
                company: companyId,
                contact: contactId,
                q: query || undefined,
                order: order === "newest" ? undefined : `order-${order}`,
              }}
            />
          </div>
          <ViewSwitcher label="Quote order" items={orderItems} />
          {contactId ? (
            <ContactFilterChip name={contactName.data} clearHref={clearContactHref} />
          ) : null}
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
            <QuotesSearch query={query} status={status} companyId={companyId} contactId={contactId} order={order} />
            <p role="status" aria-live="polite" className="text-sm font-medium tabular-nums text-ink">
              {listCountLine({ shown: total, total: allTotal, one: "quote", many: "quotes" })}
              <span className="font-normal text-muted"> · Newest first</span>
            </p>
          </div>
        </header>
        <CardBody flush className="border-t border-hairline">
          {quotes.data.length === 0 ? (
            <EmptyState
              icon={FileText}
              title={
                searching
                  ? QUOTE_LIST_EMPTY.search
                  : contactId
                    ? QUOTE_LIST_EMPTY.contact
                    : stripEmpty
                      ? stripEmpty
                      : status === "all"
                        ? "No quotes yet"
                        : status === "nudge"
                          ? "No quotes need a nudge"
                          : "No matching quotes"
              }
              headingLevel={2}
              description={
                searching
                  ? "Try another quote number, title or contact name, or clear the search."
                  : contactId
                    ? "Open all quotes to see every quote."
                    : stripFilter
                      ? "No quote matches this filter. Press the filter again to clear it."
                      : status === "all"
                        ? QUOTE_EMPTY.list
                        : status === "nudge"
                          ? QUOTE_NUDGE.empty
                          : "Choose another status or open all quotes."
              }
              action={
                (searching || Boolean(contactId) || (status !== "all" && status !== "nudge")) && (
                  <Button href={quoteListHref({ companyId })}>All quotes</Button>
                )
              }
            />
          ) : (
            <DataTable
              embedded
              rowHref={(quote) => `/quotes/${quote.id}`}
              rows={listRows}
              getRowKey={(quote) => quote.id}
              actions={(quote) => (
                <RowActions
                  name={quote.title}
                  items={[
                    { label: "Open quote", icon: "view", href: `/quotes/${quote.id}` },
                    canWrite && {
                      label: QUOTE_COPY.press,
                      icon: "copy",
                      control: <CopyQuoteButton quoteId={quote.id} name={quote.title} iconOnly />,
                    },
                    { label: "Copy quote number", icon: "copy", copyText: quote.number },
                  ]}
                />
              )}
              columns={[
                {
                  key: "title",
                  header: "Quote",
                  render: (quote) => (
                    <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1">
                      <Link
                        href={`/quotes/${quote.id}`}
                        className="flex min-h-11 min-w-0 flex-1 flex-col justify-center text-left font-medium text-ink underline-offset-2 hover:underline focus-visible:underline wrap-anywhere"
                      >
                        <small className="text-xs font-normal tabular-nums text-muted">{quote.number}</small>
                        {quote.title}
                        {status === "nudge" && quote.nudge ? (
                          <span className="text-xs font-normal tabular-nums text-muted">
                            {quote.nudge.words}
                          </span>
                        ) : (
                          <span className="text-xs font-normal tabular-nums text-muted">
                            {quoteWaitingWords({
                              status: quote.status,
                              sentAt: quote.sentAt,
                              answeredAt: quote.answeredAt,
                              today,
                              timeZone,
                            })}
                          </span>
                        )}
                        {quote.lastChasedAt ? (
                          <span className="text-xs font-normal tabular-nums text-muted">
                            {quoteChasedWords(quote.lastChasedAt, today, timeZone)}
                          </span>
                        ) : null}
                      </Link>
                      {canWrite && quote.status === "sent" && mailReady ? (
                        <QuoteFollowUpButton
                          quoteId={quote.id}
                          subject={`Following up on quote ${quote.number} from ${tenant.business_name}`}
                          body={quoteFollowUpPreview({
                            personName: quote.contactName,
                            number: quote.number,
                            title: quote.title,
                            totalWords: quoteTotalWords(quote.totalCents, currency),
                            waitWords: quoteWaitingWords({
                              status: quote.status,
                              sentAt: quote.sentAt,
                              answeredAt: quote.answeredAt,
                              today,
                              timeZone,
                            }),
                          })}
                        />
                      ) : null}
                    </div>
                  ),
                },
                {
                  key: "person",
                  header: "Customer",
                  className: "text-muted wrap-anywhere",
                  render: (quote) =>
                    quote.contactId ? (
                      <Link
                        href={`/contacts/${quote.contactId}`}
                        className="inline-flex min-h-11 max-w-full items-center wrap-anywhere text-accent hover:underline"
                      >
                        {quote.contactName ?? "Open contact"}
                      </Link>
                    ) : (
                      "No person"
                    ),
                },
                {
                  key: "status",
                  header: "Status",
                  render: (quote) => (
                    <Badge tone={QUOTE_STATUS_TONE[quote.status]}>
                      {quote.statusWords}
                    </Badge>
                  ),
                },
                {
                  key: "date",
                  header: "Date",
                  className: "text-muted tabular-nums wrap-anywhere",
                  render: (quote) => quoteListDateLabel(quote, timeZone),
                },
                {
                  key: "total",
                  header: "Total",
                  numeric: true,
                  className: "font-medium tabular-nums text-ink wrap-anywhere",
                  render: (quote) => quoteTotalWords(quote.totalCents, currency),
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
