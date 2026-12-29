import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { DataTable } from "@/components/shared/DataTable";
import { RowActions } from "@/components/shared/RowActions";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { InvoiceHeaderCard } from "@/components/client/invoices/InvoiceHeaderCard";
import { InvoiceHistoryCard } from "@/components/client/invoices/InvoiceHistoryCard";
import { InvoiceActionsCard } from "@/components/client/invoices/InvoiceActionsCard";
import { DeletedRecordNotice } from "@/components/client/DeletedRecordNotice";
import { DeleteRecordButton } from "@/components/client/DeleteRecordButton";
import { CopyClientLinkButton } from "@/components/client/quotes/CopyClientLinkButton";
import { CopyInvoiceButton } from "@/components/client/invoices/CopyInvoiceButton";
import { InvoicePayments } from "@/components/client/invoices/InvoicePayments";
import { InvoiceFiles } from "@/components/client/invoices/InvoiceFiles";
import { InvoiceRepeats } from "@/components/client/invoices/InvoiceRepeats";
import { InvoiceTrackedTime } from "@/components/client/invoices/InvoiceTrackedTime";
import { InvoiceReminders } from "@/components/client/invoices/InvoiceReminders";
import { InvoiceReminderProvider } from "@/components/client/invoices/InvoiceReminderProvider";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, canSeeMoney, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getCustomerInvoice } from "@/lib/db/customer-invoices";
import { getCustomerInvoiceLinkToken } from "@/lib/db/customer-invoice-links";
import { listCustomerInvoiceFiles } from "@/lib/db/customer-invoice-files";
import { listCustomerInvoiceReminders } from "@/lib/db/customer-invoice-reminders";
import { listCustomerInvoiceRepeats } from "@/lib/db/customer-invoice-repeats";
import { getCustomerInvoicePaymentInstructions } from "@/lib/db/customer-invoice-payment-instructions";
import { readInvoiceReminderContact } from "@/lib/invoice-reminder-contact";
import { getInvoiceOverview } from "@/lib/db/invoice-overview";
import { hasPlanFeature, readPlanLimitLine } from "@/lib/db/limits";
import { todayIn } from "@/lib/db/quotes";
import { readScheduledSend } from "@/lib/db/invoice-schedule";
import { scheduledSendLate, scheduledSendLine } from "@/lib/invoice-schedule";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { invoiceLink } from "@/lib/mail/invoice-send";
import { isFileStorageConfigured } from "@/lib/file-storage";
import {
  INVOICE_EMPTY,
  INVOICE_PUBLIC,
  INVOICE_SEND,
  invoiceMoneyWords,
  invoiceOverdueWords,
  invoicePaidByHand,
  invoiceTotalWords,
} from "@/lib/invoice-words";
import { reminderMessage } from "@/lib/reminder-message";
import { quantityWords, quotePriceWords } from "@/lib/quotes-words";
import { formatDate } from "@/lib/utils/format";
import { getServerSupabase } from "@/lib/supabase/server";
import { readDeletedRecord } from "@/lib/db/recently-deleted";

export const metadata: Metadata = { title: "Invoice" };

export default async function InvoiceDetailPage({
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
  const invoice = await getCustomerInvoice(supabase, tenant.id, id, today);
  if (!invoice.ok) {
    return (
      <PanelError
        failure={await logPageFailure(invoice.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  if (!invoice.data) {
    const deleted = await readDeletedRecord(supabase, tenant.id, "invoice", id);
    if (deleted.ok && deleted.data) {
      return <DeletedRecordNotice kind="invoice" name={deleted.data} backHref="/invoices" />;
    }
    notFound();
  }

  const data = invoice.data;
  const reminderText =
    data.owedCents > 0 && data.overdueDays != null
      ? reminderMessage({
          kind: "invoice",
          clientName: data.customerName,
          number: data.number,
          amountWords: invoiceMoneyWords(data.owedCents, data.currency),
          days: data.overdueDays,
          businessName: tenant.business_name,
        })
      : null;
  const [
    files,
    repeats,
    reminders,
    fileLimitLine,
    pdfAttachmentIncluded,
    howToPay,
    linkToken,
    reminderContact,
  ] = await Promise.all([
    listCustomerInvoiceFiles(supabase, tenant.id, data.id),
    listCustomerInvoiceRepeats(supabase, tenant.id, { invoiceId: data.id }),
    listCustomerInvoiceReminders(supabase, tenant.id, data.id),
    readPlanLimitLine(supabase, tenant.id, "files_mb"),
    hasPlanFeature(supabase, tenant.id, "invoice_pdf_attachment"),
    getCustomerInvoicePaymentInstructions(supabase, tenant.id),
    getCustomerInvoiceLinkToken(supabase, tenant.id, data.id),
    readInvoiceReminderContact(supabase, tenant.id, data.contactId),
  ]);
  if (!files.ok) {
    return (
      <PanelError
        failure={await logPageFailure(files.error, {
          tenantId: tenant.id,
          module: "quotes",
        })}
      />
    );
  }
  if (!repeats.ok) {
    return (
      <PanelError
        failure={await logPageFailure(repeats.error, {
          tenantId: tenant.id,
          module: "quotes",
        })}
      />
    );
  }
  if (!reminders.ok) {
    return (
      <PanelError
        failure={await logPageFailure(reminders.error, {
          tenantId: tenant.id,
          module: "quotes",
        })}
      />
    );
  }
  if (!howToPay.ok) {
    return (
      <PanelError
        failure={await logPageFailure(howToPay.error, {
          tenantId: tenant.id,
          module: "quotes",
        })}
      />
    );
  }
  if (!reminderContact.ok) {
    return (
      <PanelError
        failure={await logPageFailure(reminderContact.error, {
          tenantId: tenant.id,
          module: "quotes",
        })}
      />
    );
  }
  const scheduled = await readScheduledSend(supabase, tenant.id, id);
  if (!scheduled.ok) {
    return (
      <PanelError
        failure={await logPageFailure(scheduled.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  const scheduledSendAt = data.state === "draft" ? scheduled.data : null;

  const overview = await getInvoiceOverview(
    supabase,
    tenant.id,
    {
      id: data.id,
      number: data.number,
      state: data.state,
      currency: data.currency,
      dueDate: data.dueDate,
      issueDate: data.issueDate,
      totalCents: data.totalCents,
      paidByPayments: data.paidByPayments,
      sentAt: data.sentAt,
      paidAt: data.paidAt,
      voidedAt: data.voidedAt,
      createdAt: data.createdAt,
      payments: data.payments,
    },
    reminders.data,
    session.data.userId,
  );
  if (!overview.ok) {
    return (
      <PanelError
        failure={await logPageFailure(overview.error, {
          tenantId: tenant.id,
          module: "quotes",
        })}
      />
    );
  }
  const canWrite = can(role, "settings.write");
  const showMoney = canSeeMoney(role);
  const canRemind =
    data.state !== "paid" && data.state !== "void" && data.owedCents > 0;
  const clientLink = linkToken.ok && linkToken.data ? invoiceLink(linkToken.data) : null;
  const currency = data.currency;
  const paidByHand = invoicePaidByHand(data.state, data.payments.length);
  const paidCentsShown = paidByHand ? data.totalCents : data.paidCents;
  const overdueWords =
    data.overdueDays !== null ? invoiceOverdueWords(data.overdueDays) : null;

  return (
    <>
      <PageHeader
        backHref="/invoices"
        breadcrumbs={[{ label: "Invoices", href: "/invoices" }, { label: data.number }]}
        actions={
          showMoney && canWrite ? <CopyInvoiceButton invoiceId={data.id} /> : undefined
        }
      />

      <div className="space-y-4">
        <InvoiceHeaderCard
          invoice={data}
          paidCents={paidCentsShown}
          recordedPaidCents={data.paidCents}
          overdueWords={overdueWords}
        />

      <div className="grid min-w-0 items-start gap-4 wrap-anywhere xl:grid-cols-3">
        <Card className="min-w-0 xl:col-span-2">
          <CardHeader
            title={tenant.business_name}
            description="This is what your customer reads."
            action={
              data.state === "draft" && canWrite ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    href={`/invoices/${data.id}/edit`}
                    size="sm"
                    variant="secondary"
                    className="min-h-11 sm:min-h-0"
                  >
                    Edit invoice
                  </Button>
                  <InvoiceTrackedTime
                    invoiceId={data.id}
                    currency={currency}
                    canWrite={canWrite}
                    today={today}
                  />
                </div>
              ) : null
            }
          />
          <CardBody className="space-y-4 border-t border-hairline">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink">{data.customerName ?? "No customer"}</p>
                {data.companyName && data.companyName !== data.customerName ? (
                  <p className="text-xs text-muted">{data.companyName}</p>
                ) : null}
                <p className="text-xs tabular-nums text-muted">{data.number}</p>
              </div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                <div>
                  <dt className="text-muted">Issue day</dt>
                  <dd className="tabular-nums text-ink">{formatDate(data.issueDate, "UTC")}</dd>
                </div>
                <div>
                  <dt className="text-muted">Due day</dt>
                  <dd className="tabular-nums text-ink">{formatDate(data.dueDate, "UTC")}</dd>
                </div>
              </dl>
            </div>

            {data.lines.length === 0 ? (
              <p className="text-sm text-muted">{INVOICE_EMPTY.lines}</p>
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
                    className: "whitespace-nowrap tabular-nums text-muted",
                    render: (line) => quotePriceWords(line.unitPriceCents, currency),
                  },
                  {
                    key: "lineTotal",
                    header: "Line total",
                    className: "whitespace-nowrap font-medium tabular-nums text-ink",
                    render: (line) => invoiceTotalWords(line.amountCents, currency),
                  },
                ]}
              />
            )}

            <div className="flex flex-wrap items-start justify-between gap-3 border-t border-hairline pt-3">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <p className="text-sm font-medium text-ink">Total</p>
                <p className="text-sm font-semibold tabular-nums text-ink">
                  {invoiceTotalWords(data.totalCents, currency)}
                </p>
              </div>
              {howToPay.data ? (
                <aside
                  aria-label={INVOICE_PUBLIC.howToPay}
                  className="w-full min-w-0 rounded-card border border-hairline bg-surface px-3 py-2 sm:w-auto sm:max-w-xs"
                >
                  <p className="text-xs font-semibold text-ink">
                    {INVOICE_PUBLIC.howToPay}
                  </p>
                  <p className="mt-1 whitespace-pre-line text-xs text-muted wrap-anywhere">
                    {howToPay.data}
                  </p>
                </aside>
              ) : null}
            </div>

            {data.note ? <p className="text-sm text-muted">{data.note}</p> : null}
            <InvoicePayments
              invoiceId={data.id}
              state={data.state}
              currency={currency}
              totalCents={data.totalCents}
              paidCents={data.paidCents}
              owedCents={data.owedCents}
              paidByPayments={data.paidByPayments}
              payments={overview.data.payments}
              canWrite={canWrite}
              showMoney={showMoney}
            />
            <InvoiceFiles
              invoiceId={data.id}
              files={files.data}
              canWrite={canWrite}
              storageReady={isFileStorageConfigured()}
              limitLine={fileLimitLine}
            />
            {!pdfAttachmentIncluded ? (
              <p role="status" className="text-xs text-muted">
                {INVOICE_SEND.pdfPlanLine}
              </p>
            ) : null}
          </CardBody>
        </Card>

        <div className="space-y-4">
          <InvoiceReminderProvider initialReminders={reminders.data}>
            <InvoiceActionsCard
              invoiceId={data.id}
              invoiceNumber={data.number}
              state={data.state}
              stateWords={data.stateWords}
              canWrite={canWrite}
              currency={currency}
              owedCents={data.owedCents}
              today={today}
              scheduledAt={scheduledSendAt}
              scheduledLine={
                scheduledSendAt ? scheduledSendLine(scheduledSendAt, new Date(), timeZone) : null
              }
              scheduledLate={scheduledSendLate(scheduledSendAt, new Date())}
              canRemind={canRemind}
              contactId={data.contactId}
              contactEmail={reminderContact.data.email}
              timeZone={timeZone}
              clientLink={clientLink}
              copyAction={clientLink ? <CopyClientLinkButton value={clientLink} /> : null}
              reminderText={reminderText}
              deleteAction={
                canWrite ? (
                  <DeleteRecordButton
                    type="invoice"
                    id={data.id}
                    name={data.number}
                    wasSent={Boolean(data.sentAt)}
                    redirectTo="/invoices"
                  />
                ) : null
              }
            />
            {showMoney ? (
              <InvoiceHistoryCard
                invoiceId={data.id}
                state={data.state}
                issueDate={data.issueDate}
                entries={overview.data.activity}
                timeZone={timeZone}
              />
            ) : null}
            <InvoiceReminders
              reminders={reminders.data}
              sentCount={overview.data.reminderSummary.sentCount}
              lastSentAt={overview.data.reminderSummary.lastSentAt}
              timeZone={timeZone}
            />
            <InvoiceRepeats
              repeats={repeats.data}
              canWrite={canWrite}
              context="invoice"
              sourceInvoiceId={
                data.state === "draft" || data.state === "sent" ? data.id : undefined
              }
              sourceCustomerName={data.customerName}
              sourceTotalCents={data.totalCents}
              sourceCurrency={currency}
              today={today}
            />
          </InvoiceReminderProvider>
        </div>
      </div>
      </div>
    </>
  );
}
