import Link from "next/link";
import { DataTable } from "@/components/shared/DataTable";
import { RowActions } from "@/components/shared/RowActions";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { CopyClientLinkButton } from "@/components/client/quotes/CopyClientLinkButton";
import { CopyQuoteButton } from "@/components/client/quotes/CopyQuoteButton";
import { SaveQuoteTemplateButton } from "@/components/client/quotes/SaveQuoteTemplateButton";
import { QuoteHeaderCard } from "@/components/client/quotes/QuoteHeaderCard";
import { QuoteHistoryCard } from "@/components/client/quotes/QuoteHistoryCard";
import { QuoteStatusButtons } from "@/components/client/quotes/QuoteStatusButtons";
import { DeleteRecordButton } from "@/components/client/DeleteRecordButton";
import { DeletedRecordNotice } from "@/components/client/DeletedRecordNotice";
import { SendQuoteButton } from "@/components/client/quotes/SendQuoteButton";
import { MakeInvoiceButton } from "@/components/client/invoices/MakeInvoiceButton";
import { MakeDepositButton } from "@/components/client/invoices/MakeDepositButton";
import { INVOICE_DEPOSIT } from "@/lib/invoice-deposit";
import { StartProjectButton } from "@/components/client/projects/StartProjectButton";
import { CopyReminderButton } from "@/components/client/reminders/CopyReminderButton";
import { daysBetween } from "@/lib/follow-up-nudges";
import { reminderMessage } from "@/lib/reminder-message";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession, getEnabledFeatureKeys } from "@/lib/auth/session";
import { featureKey } from "@/lib/modules";
import { getProjectForQuote } from "@/lib/db/projects";
import { PROJECT_FROM_QUOTE } from "@/lib/projects";
import { getInvoiceForQuote } from "@/lib/db/customer-invoices";
import { getQuote, todayIn } from "@/lib/db/quotes";
import { getQuoteLinkToken, quoteHasLiveLink } from "@/lib/db/quote-links";
import { buildQuoteHistory } from "@/lib/quote-history";
import {
  QUOTE_CUSTOMER,
  QUOTE_EMPTY,
  QUOTE_SEND,
  dayWords,
  quantityWords,
  quoteClosed,
  quotePriceWords,
  quoteTotalWords,
  validUntilWords,
} from "@/lib/quotes-words";
import { INVOICE_MAKE } from "@/lib/invoice-words";
import { quoteLink } from "@/lib/mail/quote-send";
import { formatDateTime } from "@/lib/utils/format";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { getServerSupabase } from "@/lib/supabase/server";
import { readDeletedRecord } from "@/lib/db/recently-deleted";

export const metadata: Metadata = { title: "Quote" };

export default async function QuoteDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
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

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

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
  const quote = await getQuote(supabase, tenant.id, id, today);
  if (!quote.ok) {
    return (
      <PanelError
        failure={await logPageFailure(quote.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  if (!quote.data) {
    const deleted = await readDeletedRecord(supabase, tenant.id, "quote", id);
    if (deleted.ok && deleted.data) {
      return <DeletedRecordNotice kind="quote" name={deleted.data} backHref="/quotes" />;
    }
    notFound();
  }

  const data = quote.data;
  const currency = tenant.currency_code ?? null;
  const canWrite = can(role, "settings.write");
  const answeredByCustomer = data.answered && data.answerSource === "customer";
  const answeredWords = data.answeredAt ? formatDateTime(data.answeredAt, timeZone) : null;
  const closed = quoteClosed(data.status, data.validUntil, today, data.answerSource)
    ? QUOTE_SEND.closed
    : null;
  const [liveLink, linkToken, quoteInvoice, features] = await Promise.all([
    quoteHasLiveLink(supabase, tenant.id, id, today),
    getQuoteLinkToken(supabase, tenant.id, id),
    getInvoiceForQuote(supabase, tenant.id, id),
    getEnabledFeatureKeys(tenant.id),
  ]);
  const projectsOn = features.includes(featureKey("core_crm", "projects"));
  const quoteProject = projectsOn ? await getProjectForQuote(supabase, tenant.id, id) : null;
  if (quoteProject && !quoteProject.ok) {
    return (
      <PanelError
        failure={await logPageFailure(quoteProject.error, {
          tenantId: tenant.id,
          module: "quotes",
        })}
      />
    );
  }
  const existingProject = quoteProject?.ok ? quoteProject.data : null;
  if (!quoteInvoice.ok) {
    return (
      <PanelError
        failure={await logPageFailure(quoteInvoice.error, {
          tenantId: tenant.id,
          module: "quotes",
        })}
      />
    );
  }
  const existingInvoice = quoteInvoice.data;
  const reminderText =
    data.status === "sent" && !data.expired
      ? reminderMessage({
          kind: "quote",
          clientName: data.contactName,
          number: data.number,
          amountWords: quoteTotalWords(data.totalCents, currency),
          days: data.sentAt ? daysBetween(data.sentAt.slice(0, 10), today) : 0,
          businessName: tenant.business_name,
        })
      : null;
  const hasLiveLink = liveLink.ok ? liveLink.data : false;
  const clientLink = linkToken.ok && linkToken.data ? quoteLink(linkToken.data) : null;
  const history = buildQuoteHistory({
    status: data.status,
    createdAt: data.createdAt,
    sentAt: data.sentAt,
    answeredAt: data.answeredAt,
    answerSource: data.answerSource,
  });

  return (
    <>
      <PageHeader
        backHref="/quotes"
        breadcrumbs={[{ label: "Quotes", href: "/quotes" }, { label: data.number }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {existingInvoice ? (
              <p className="text-sm text-muted">
                {existingInvoice.deposit ? INVOICE_DEPOSIT.alreadyDeposit : INVOICE_MAKE.existing}{" "}
                <Link
                  href={`/invoices/${existingInvoice.id}`}
                  className="inline-flex min-h-11 items-center font-medium text-accent underline-offset-2 hover:underline"
                >
                  {existingInvoice.deposit ? INVOICE_DEPOSIT.open : existingInvoice.number}
                </Link>
              </p>
            ) : null}
            {canWrite && !existingInvoice && (data.status === "accepted" || data.status === "sent") ? (
              <MakeInvoiceButton quoteId={data.id} needsConfirm={data.status === "sent"} />
            ) : null}
            {canWrite && !existingInvoice && data.status === "accepted" && data.totalCents > 0 ? (
              <MakeDepositButton
                quoteId={data.id}
                quoteNumber={data.number}
                totalCents={data.totalCents}
                currency={currency}
              />
            ) : null}
            {existingProject ? (
              <p className="text-sm text-muted">
                {PROJECT_FROM_QUOTE.existing}{" "}
                <Link
                  href={`/projects/${existingProject.id}`}
                  className="inline-flex min-h-11 items-center font-medium text-accent underline-offset-2 hover:underline"
                >
                  {PROJECT_FROM_QUOTE.open}
                </Link>
              </p>
            ) : canWrite && projectsOn && data.status === "accepted" ? (
              <StartProjectButton
                quoteId={data.id}
                quoteNumber={data.number}
                defaultName={data.title}
              />
            ) : null}
            {canWrite && data.status === "draft" ? (
              <Button href={`/quotes/${data.id}/edit`} variant="secondary" size="sm" className="min-h-11">
                Edit quote
              </Button>
            ) : null}
            {canWrite && reminderText ? <CopyReminderButton message={reminderText} /> : null}
            {canWrite ? (
              <SaveQuoteTemplateButton quoteId={data.id} defaultName={data.title} />
            ) : null}
            {canWrite ? <CopyQuoteButton quoteId={data.id} name={data.title} /> : null}
            {clientLink ? <CopyClientLinkButton value={clientLink} /> : null}
            {canWrite ? (
              <DeleteRecordButton
                type="quote"
                id={data.id}
                name={data.number}
                wasSent={Boolean(data.sentAt)}
                redirectTo="/quotes"
              />
            ) : null}
            <Button href="/invoices" variant="secondary" size="sm">
              Invoices
            </Button>
          </div>
        }
      />

      <div className="space-y-4">
        <QuoteHeaderCard quote={data} currency={currency} />

      <div className="grid min-w-0 items-start gap-4 wrap-anywhere xl:grid-cols-3">
        <Card className="min-w-0 xl:col-span-2">
          <CardHeader
            title={tenant.business_name}
            description="This is what your customer reads."
          />
          <CardBody className="space-y-4 border-t border-hairline">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-ink">{data.contactName ?? "No person"}</p>
                <p className="text-xs text-muted">{data.number}</p>
              </div>
              <p className="text-xs text-muted">{validUntilWords(data.validUntil)}</p>
            </div>

            {data.lines.length === 0 ? (
              <p className="text-sm text-muted">{QUOTE_EMPTY.lines}</p>
            ) : (
              <DataTable
                rows={data.lines}
                getRowKey={(line) => line.id}
                actions={(line) => (
                  <RowActions
                    name={line.description}
                    items={[{ label: "Copy line description", icon: "copy", copyText: line.description }]}
                  />
                )}
                columns={[
                  {
                    key: "work",
                    header: "Work",
                    className: "text-ink wrap-anywhere",
                    render: (line) => line.description,
                  },
                  {
                    key: "quantity",
                    header: "Quantity",
                    className: "tabular-nums text-muted",
                    render: (line) => quantityWords(line.quantity),
                  },
                  {
                    key: "unitPrice",
                    header: "Unit price",
                    className: "tabular-nums text-muted wrap-anywhere",
                    render: (line) => quotePriceWords(line.unitPriceCents, currency),
                  },
                  {
                    key: "lineTotal",
                    header: "Line total",
                    className: "font-medium tabular-nums text-ink wrap-anywhere",
                    render: (line) => quotePriceWords(line.lineTotalCents, currency),
                  },
                ]}
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
              <p className="text-sm font-medium text-ink">Total</p>
              <p className="text-sm font-semibold tabular-nums text-ink">
                {quoteTotalWords(data.totalCents, currency)}
              </p>
            </div>

            {data.note ? <p className="text-sm text-muted">{data.note}</p> : null}
            {data.answered && answeredWords ? (
              <p className="text-xs text-muted">
                {answeredByCustomer
                  ? `The customer answered this quote on ${answeredWords}.`
                  : `You answered this quote on ${answeredWords}.`}
              </p>
            ) : null}
            {data.signature ? (
              <div className="space-y-2 border-t border-hairline pt-3">
                <p className="text-xs text-muted">
                  {QUOTE_CUSTOMER.signedLine(
                    data.signature.name,
                    dayWords(data.signature.signedAt, timeZone),
                  )}
                </p>
                <img
                  src={data.signature.image}
                  alt=""
                  className="max-h-28 w-auto max-w-full rounded-control border border-hairline bg-white p-1"
                />
              </div>
            ) : null}
            {data.serviceName ? (
              <p className="text-xs text-muted">Service: {data.serviceName}</p>
            ) : null}
          </CardBody>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Where this quote stands"
              description="A press writes the status and the day it changed."
            />
            <CardBody className="space-y-4 border-t border-hairline">
              <SendQuoteButton
                quoteId={data.id}
                canWrite={canWrite}
                sent={Boolean(data.sentAt)}
                closed={closed}
                hasLiveLink={hasLiveLink}
              />
              <QuoteStatusButtons
                quoteId={data.id}
                status={data.status}
                canWrite={canWrite}
                expired={data.expired}
                validUntil={data.validUntil}
                answeredByCustomer={answeredByCustomer}
              />
              {existingInvoice ? (
                <p className="text-sm text-muted">
                  Invoice made:{" "}
                  <Link
                    href={`/invoices/${existingInvoice.id}`}
                    className="inline-flex min-h-11 items-center font-medium text-accent underline-offset-2 hover:underline"
                  >
                    {existingInvoice.number}
                  </Link>
                  .
                </p>
              ) : null}
            </CardBody>
          </Card>
          <QuoteHistoryCard entries={history} timeZone={timeZone} />
        </div>
      </div>
      </div>
    </>
  );
}
