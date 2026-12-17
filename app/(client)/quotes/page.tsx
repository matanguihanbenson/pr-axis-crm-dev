import { FileText, Plus } from "lucide-react";
import { z } from "zod";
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
import { CopyQuoteButton } from "@/components/client/quotes/CopyQuoteButton";
import { DownloadCsvButton } from "@/components/client/DownloadCsvButton";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { listQuotes, todayIn, QUOTE_PAGE_SIZE } from "@/lib/db/quotes";
import {
  QUOTE_COPY,
  QUOTE_EMPTY,
  QUOTE_NUDGE,
  QUOTE_STATUS,
  quoteNudgeChip,
  quoteTotalWords,
} from "@/lib/quotes-words";
import { formatDate } from "@/lib/utils/format";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Quotes" };

const views = ["all", "draft", "sent", "accepted", "declined", "expired"] as const;
const statuses = [...views, "nudge"] as const;

export default async function QuotesPage({ searchParams }: {
  searchParams: Promise<{ status?: string; page?: string; company?: string }>;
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
  const quotes = await listQuotes(supabase, tenant.id, today, {
    page,
    status: status === "all" ? undefined : status,
    timeZone,
    companyId,
  });
  if (!quotes.ok) {
    return (
      <PanelError
        failure={await logPageFailure(quotes.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }

  const pages = Math.ceil((quotes.total ?? 0) / QUOTE_PAGE_SIZE);
  const companyQuery = companyId ? `&company=${companyId}` : "";
  const href = (index: number) => `/quotes?status=${status}&page=${index}${companyQuery}`;
  if (page > 1 && page > pages) redirect(href(Math.max(1, pages)));
  const currency = tenant.currency_code ?? null;
  const canWrite = can(role, "settings.write");
  const nudgeChip = quoteNudgeChip(quotes.nudgeCount ?? 0);
  const viewHref = (value: string) => {
    const query = new URLSearchParams();
    if (value !== "all") query.set("status", value);
    if (companyId) query.set("company", companyId);
    const text = query.toString();
    return text ? `/quotes?${text}` : "/quotes";
  };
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
        actions={canWrite ? (
          <Button href="/quotes/new" variant="primary" size="sm" icon={<Plus aria-hidden />}>New quote</Button>
        ) : undefined}
      />
      <Card>
        <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 max-sm:[&>nav]:grid max-sm:[&>nav]:w-full max-sm:[&>nav]:grid-cols-3">
          <ViewSwitcher label="Quote status" items={viewItems} />
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs tabular-nums text-muted">{quotes.total} {quotes.total === 1 ? "quote" : "quotes"} · Newest first</p>
            <DownloadCsvButton
              kind="quotes"
              params={{ status: status === "all" ? undefined : status, company: companyId }}
            />
          </div>
        </header>
        <CardBody flush className="border-t border-hairline">
          {quotes.data.length === 0 ? (
            <EmptyState
              icon={FileText}
              title={
                status === "all"
                  ? "No quotes yet"
                  : status === "nudge"
                    ? "No quotes need a nudge"
                    : "No matching quotes"
              }
              headingLevel={2}
              description={
                status === "all"
                  ? QUOTE_EMPTY.list
                  : status === "nudge"
                    ? QUOTE_NUDGE.empty
                    : "Choose another status or open all quotes."
              }
              action={
                status !== "all" &&
                status !== "nudge" && (
                  <Button href={companyId ? `/quotes?company=${companyId}` : "/quotes"}>All quotes</Button>
                )
              }
            />
          ) : (
            <DataTable
              embedded
              rowHref={(quote) => `/quotes/${quote.id}`}
              rows={quotes.data}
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
                    <Link
                      href={`/quotes/${quote.id}`}
                      className="flex min-h-11 flex-col justify-center text-left font-medium text-ink underline-offset-2 hover:underline focus-visible:underline wrap-anywhere"
                    >
                      <small className="text-xs font-normal tabular-nums text-muted">{quote.number}</small>
                      {quote.title}
                      {status === "nudge" && quote.nudge ? (
                        <span className="text-xs font-normal tabular-nums text-muted">
                          {quote.nudge.words}
                        </span>
                      ) : null}
                    </Link>
                  ),
                },
                {
                  key: "person",
                  header: "Customer",
                  className: "text-muted wrap-anywhere",
                  render: (quote) => quote.contactName ?? "No person",
                },
                {
                  key: "status",
                  header: "Status",
                  render: (quote) => (
                    <Badge tone={quote.status === "accepted" ? "ok" : quote.status === "declined" ? "danger" : quote.expired ? "warn" : "neutral"}>
                      {quote.statusWords}
                    </Badge>
                  ),
                },
                {
                  key: "validUntil",
                  header: "Valid until",
                  className: "text-muted tabular-nums",
                  render: (quote) => quote.validUntil ? formatDate(quote.validUntil, "UTC") : "No end date",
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
    </>
  );
}
