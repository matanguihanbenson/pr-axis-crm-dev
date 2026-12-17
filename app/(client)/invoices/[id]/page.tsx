import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { DataTable } from "@/components/shared/DataTable";
import { RowActions } from "@/components/shared/RowActions";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { InvoiceStateButtons } from "@/components/client/invoices/InvoiceStateButtons";
import { InvoicePayments } from "@/components/client/invoices/InvoicePayments";
import { InvoiceFiles } from "@/components/client/invoices/InvoiceFiles";
import { InvoiceRepeats } from "@/components/client/invoices/InvoiceRepeats";
import { InvoiceReminders } from "@/components/client/invoices/InvoiceReminders";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getCustomerInvoice } from "@/lib/db/customer-invoices";
import { listCustomerInvoiceFiles } from "@/lib/db/customer-invoice-files";
import { listCustomerInvoiceReminders } from "@/lib/db/customer-invoice-reminders";
import { listCustomerInvoiceRepeats } from "@/lib/db/customer-invoice-repeats";
import { getCustomerInvoicePaymentInstructions } from "@/lib/db/customer-invoice-payment-instructions";
import { hasPlanFeature, readPlanLimitLine } from "@/lib/db/limits";
import { todayIn } from "@/lib/db/quotes";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { isFileStorageConfigured } from "@/lib/file-storage";
import {
  INVOICE_EMPTY,
  INVOICE_PAYMENT_NOTE,
  INVOICE_PUBLIC,
  INVOICE_SEND,
  INVOICE_STATE_TONE,
  invoiceOverdueWords,
  invoiceTotalWords,
} from "@/lib/invoice-words";
import { quantityWords, quotePriceWords } from "@/lib/quotes-words";
import { formatDate, formatDateTime } from "@/lib/utils/format";
import { getServerSupabase } from "@/lib/supabase/server";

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
  if (!invoice.data) notFound();

  const data = invoice.data;
  const [files, repeats, reminders, fileLimitLine, pdfAttachmentIncluded, howToPay] =
    await Promise.all([
      listCustomerInvoiceFiles(supabase, tenant.id, data.id),
      listCustomerInvoiceRepeats(supabase, tenant.id, { invoiceId: data.id }),
      listCustomerInvoiceReminders(supabase, tenant.id, data.id),
      readPlanLimitLine(supabase, tenant.id, "files_mb"),
      hasPlanFeature(supabase, tenant.id, "invoice_pdf_attachment"),
      getCustomerInvoicePaymentInstructions(supabase, tenant.id),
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
  const canWrite = can(role, "settings.write");
  const currency = data.currency;

  return (
    <>
      <PageHeader
        title={data.number}
        description={`${tenant.business_name} · ${data.stateWords}`}
        backHref="/invoices"
        breadcrumbs={[{ label: "Invoices", href: "/invoices" }, { label: data.number }]}
      />

      <div className="grid min-w-0 items-start gap-4 wrap-anywhere xl:grid-cols-3">
        <Card className="min-w-0 xl:col-span-2">
          <CardHeader
            title={tenant.business_name}
            description="This is what your customer reads."
            action={<Badge tone={INVOICE_STATE_TONE[data.state]}>{data.stateWords}</Badge>}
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

            {data.quoteId ? (
              <p className="text-xs text-muted">
                From quote{" "}
                <Link
                  href={`/quotes/${data.quoteId}`}
                  className="inline-flex min-h-11 items-center font-medium text-ink underline-offset-2 hover:underline focus-visible:underline sm:min-h-0"
                >
                  {data.quoteNumber ?? "View quote"}
                </Link>
                {data.quoteTitle ? ` · ${data.quoteTitle}` : null}
              </p>
            ) : null}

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
                    className: "tabular-nums text-muted wrap-anywhere",
                    render: (line) => quotePriceWords(line.unitPriceCents, currency),
                  },
                  {
                    key: "lineTotal",
                    header: "Line total",
                    className: "font-medium tabular-nums text-ink wrap-anywhere",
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
              payments={data.payments}
              canWrite={canWrite}
              today={today}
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
            {data.overdueDays !== null ? (
              <p className="text-xs text-danger">{invoiceOverdueWords(data.overdueDays)}</p>
            ) : null}
            {data.sentAt ? (
              <p className="text-xs text-muted">Sent on {formatDateTime(data.sentAt, timeZone)}.</p>
            ) : null}
            {data.paidAt ? (
              <p className="text-xs text-muted">
                Marked paid on {formatDateTime(data.paidAt, timeZone)}.
              </p>
            ) : null}
            {data.voidedAt ? (
              <p className="text-xs text-muted">
                Voided on {formatDateTime(data.voidedAt, timeZone)}.
              </p>
            ) : null}
          </CardBody>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader
              title="Where this invoice stands"
              description="A press writes the state and the day it changed."
            />
            <CardBody className="space-y-4 border-t border-hairline">
              {canWrite ? (
                <InvoiceStateButtons invoiceId={data.id} state={data.state} />
              ) : (
                <p className="text-sm text-muted">{data.stateWords}</p>
              )}
              <p className="border-t border-hairline pt-3 text-xs text-muted">
                {INVOICE_PAYMENT_NOTE}
              </p>
            </CardBody>
          </Card>
          <InvoiceReminders
            invoiceId={data.id}
            canWrite={canWrite}
            canRemind={data.overdueDays !== null}
            reminders={reminders.data}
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
        </div>
      </div>
    </>
  );
}
