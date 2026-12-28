import { RotateCcw } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DownloadCsvButton } from "@/components/client/DownloadCsvButton";
import { DataTable } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { Card, CardBody } from "@/components/ui/Card";
import { canSeeMoney, isClientRole } from "@/lib/auth/roles";
import { dateInZone } from "@/lib/booking";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { listRefundRows, type RefundListRow } from "@/lib/db/refund-list";
import { readRefundedByPeriod } from "@/lib/db/refunds-by-period";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { PAYMENT_REFUND } from "@/lib/payment-refund-words";
import {
  REFUND_LIST_COPY,
  REFUND_RANGES,
  parseRefundRange,
  refundEmptyWords,
  refundHref,
  refundRangeBounds,
  refundRangeWhen,
  refundTotalLines,
} from "@/lib/refund-list";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils/format";
import { formatMoney } from "@/lib/utils/money";

export const metadata: Metadata = { title: "Refunds" };

export default async function RefundsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; page?: string }>;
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

  const params = await searchParams;
  const range = parseRefundRange(params.range);
  const page = Math.min(20, Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1));
  const today = dateInZone(new Date(), tenant.timezone ?? "Asia/Manila");
  const bounds = refundRangeBounds(range, today);
  const from = bounds.from || "0000-01-01";
  const to = bounds.to || "9999-12-31";
  const showMoney = canSeeMoney(role);

  const header = (
    <PageHeader
      title={REFUND_LIST_COPY.title}
      description={REFUND_LIST_COPY.description}
      actions={
        <Link
          href="/payments"
          className="touch-target inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-2 hover:underline focus-visible:underline"
        >
          Payments
        </Link>
      }
    />
  );

  if (!showMoney) {
    return (
      <>
        {header}
        <Card>
          <CardBody>
            <p className="text-sm text-muted">{PAYMENT_REFUND.noMoney}</p>
          </CardBody>
        </Card>
      </>
    );
  }

  const [list, totals] = await Promise.all([
    listRefundRows(supabase, tenant.id, { from: bounds.from, to: bounds.to }, { page }),
    readRefundedByPeriod(supabase, tenant.id, from, to),
  ]);
  if (!list.ok) {
    return (
      <PanelError
        failure={await logPageFailure(list.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  if (!totals.ok) {
    await logPageFailure(totals.error, { tenantId: tenant.id, module: "quotes" });
  }

  const totalLines = totals.ok ? refundTotalLines(totals.data, range) : [];

  return (
    <>
      {header}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <ViewSwitcher
              label={REFUND_LIST_COPY.rangeLabel}
              items={REFUND_RANGES.map((entry) => ({
                value: entry.key,
                label: entry.label,
                href: refundHref(entry.key),
                isActive: range === entry.key,
              }))}
            />
            <DownloadCsvButton kind="refunds" params={{ range }} />
          </div>
          <p
            role="status"
            aria-live="polite"
            className="text-sm font-medium tabular-nums text-ink"
          >
            {totalLines.length > 0
              ? totalLines.join(" · ")
              : `${formatMoney(0, tenant.currency_code ?? "USD")} refunded ${refundRangeWhen(range)}.`}
          </p>
        </div>

        <Card>
          <CardBody flush>
            {list.data.off ? (
              <p className="p-4 text-sm text-muted">{PAYMENT_REFUND.off}</p>
            ) : list.data.rows.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={RotateCcw}
                  title={refundEmptyWords(range)}
                  headingLevel={2}
                  description="A payment you mark as refunded shows here on the day the money went back."
                />
              </div>
            ) : (
              <DataTable
                embedded
                rowHref={(refund) => `/payments/${refund.id}`}
                rows={list.data.rows}
                getRowKey={(refund) => refund.id}
                columns={[
                  {
                    key: "refundedOn",
                    header: REFUND_LIST_COPY.columns.day,
                    className: "text-muted tabular-nums",
                    render: (refund: RefundListRow) => formatDate(refund.refundedOn, "UTC"),
                  },
                  {
                    key: "client",
                    header: REFUND_LIST_COPY.columns.client,
                    className: "text-muted wrap-anywhere",
                    render: (refund: RefundListRow) => refund.clientName ?? REFUND_LIST_COPY.noClient,
                  },
                  {
                    key: "invoice",
                    header: REFUND_LIST_COPY.columns.invoice,
                    render: (refund: RefundListRow) => (
                      <Link
                        href={`/payments/${refund.id}`}
                        className="inline-flex min-h-11 items-center font-medium tabular-nums text-ink underline-offset-2 hover:underline focus-visible:underline"
                      >
                        {refund.invoiceNumber}
                      </Link>
                    ),
                  },
                  {
                    key: "amount",
                    header: REFUND_LIST_COPY.columns.amount,
                    numeric: true,
                    className: "font-medium tabular-nums text-ink wrap-anywhere",
                    render: (refund: RefundListRow) =>
                      formatMoney(refund.amountCents / 100, refund.currency),
                  },
                  {
                    key: "reason",
                    header: REFUND_LIST_COPY.columns.reason,
                    className: "text-muted wrap-anywhere",
                    render: (refund: RefundListRow) => refund.reason ?? REFUND_LIST_COPY.noReason,
                  },
                  {
                    key: "markedBy",
                    header: REFUND_LIST_COPY.columns.markedBy,
                    className: "text-muted wrap-anywhere",
                    render: (refund: RefundListRow) =>
                      refund.refundedByName ?? REFUND_LIST_COPY.teamMember,
                  },
                ]}
              />
            )}
          </CardBody>
          {!list.data.off && list.data.rows.length > 0 ? (
            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline px-4 py-3">
              <p role="status" aria-live="polite" className="text-xs tabular-nums text-muted">
                {REFUND_LIST_COPY.shown(list.data.rows.length, list.data.total)}
              </p>
              {list.data.rows.length < list.data.total ? (
                <Link
                  href={refundHref(range, page + 1)}
                  className="touch-target inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-2 hover:underline focus-visible:underline"
                >
                  {REFUND_LIST_COPY.loadMore}
                </Link>
              ) : null}
            </footer>
          ) : null}
        </Card>
      </div>
    </>
  );
}
