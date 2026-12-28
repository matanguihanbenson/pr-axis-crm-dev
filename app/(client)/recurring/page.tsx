import { CalendarClock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DataTable } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardBody } from "@/components/ui/Card";
import { canSeeMoney, isClientRole } from "@/lib/auth/roles";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { getClientSession } from "@/lib/auth/session";
import { listCustomerInvoiceRepeats, type CustomerInvoiceRepeat } from "@/lib/db/customer-invoice-repeats";
import { readArchivedClientIds } from "@/lib/db/recurring";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import {
  RECURRING,
  recurringSummary,
  repeatPeriodWords,
  type RepeatForSummary,
} from "@/lib/recurring";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils/format";
import { formatMoney } from "@/lib/utils/money";

export const metadata: Metadata = { title: "Repeat invoices" };

function toSummary(repeat: CustomerInvoiceRepeat): RepeatForSummary {
  return {
    id: repeat.id,
    currency: repeat.currency,
    frequency: repeat.frequency,
    intervalWeeks: repeat.intervalWeeks,
    state: repeat.state,
    mode: repeat.mode,
    copiesMade: repeat.copiesMade,
    endsAfter: repeat.endsAfter,
    contactId: repeat.contactId,
    companyId: repeat.companyId,
    totalCents: repeat.totalCents,
  };
}

export default async function RecurringPage() {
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

  const header = (
    <PageHeader
      title={RECURRING.title}
      description={RECURRING.description}
      actions={
        <Link
          href="/invoices"
          className="touch-target inline-flex min-h-11 items-center text-sm font-medium text-accent underline-offset-2 hover:underline focus-visible:underline"
        >
          Invoices
        </Link>
      }
    />
  );

  if (!canSeeMoney(role)) {
    return (
      <>
        {header}
        <Card>
          <CardBody>
            <p className="text-sm text-muted">{RECURRING.noMoney}</p>
          </CardBody>
        </Card>
      </>
    );
  }

  const repeats = await listCustomerInvoiceRepeats(supabase, tenant.id);
  if (!repeats.ok) {
    return (
      <PanelError
        failure={await logPageFailure(repeats.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }

  const archived = await readArchivedClientIds(
    supabase,
    tenant.id,
    repeats.data.flatMap((repeat) => [repeat.contactId ?? "", repeat.companyId ?? ""]),
  );
  const archivedIds = archived.ok ? archived.data : new Set<string>();
  const summary = recurringSummary(repeats.data.map(toSummary), archivedIds);

  return (
    <>
      {header}
      <div className="space-y-4">
        <div role="status" aria-live="polite" className="space-y-1">
          {summary.lines.length > 0 ? (
            summary.lines.map((line) => (
              <p key={line.currency} className="text-sm text-ink">
                <span className="font-medium tabular-nums">{RECURRING.monthlyLine(line.amountWords)}</span>{" "}
                <span className="text-muted tabular-nums">{line.countWords}</span>
              </p>
            ))
          ) : (
            <p className="text-sm text-muted">{summary.empty}</p>
          )}
        </div>

        <Card>
          <CardBody flush>
            {repeats.data.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={CalendarClock}
                  title={RECURRING.empty}
                  headingLevel={2}
                  description="Open a sent invoice and press Repeat this invoice to start one."
                />
              </div>
            ) : (
              <DataTable
                embedded
                rows={repeats.data}
                getRowKey={(repeat: CustomerInvoiceRepeat) => repeat.id}
                columns={[
                  {
                    key: "client",
                    header: RECURRING.columns.client,
                    className: "text-ink wrap-anywhere",
                    render: (repeat: CustomerInvoiceRepeat) => repeat.customerName || RECURRING.noClient,
                  },
                  {
                    key: "what",
                    header: RECURRING.columns.what,
                    className: "text-muted wrap-anywhere",
                    render: (repeat: CustomerInvoiceRepeat) =>
                      repeat.note?.trim() || repeat.invoiceNumber || RECURRING.noNote,
                  },
                  {
                    key: "amount",
                    header: RECURRING.columns.amount,
                    numeric: true,
                    className: "font-medium tabular-nums text-ink wrap-anywhere",
                    render: (repeat: CustomerInvoiceRepeat) =>
                      formatMoney(repeat.totalCents / 100, repeat.currency),
                  },
                  {
                    key: "cadence",
                    header: RECURRING.columns.cadence,
                    className: "text-muted wrap-anywhere",
                    render: (repeat: CustomerInvoiceRepeat) =>
                      repeatPeriodWords(
                        toSummary(repeat),
                        Boolean(
                          (repeat.contactId && archivedIds.has(repeat.contactId)) ||
                            (repeat.companyId && archivedIds.has(repeat.companyId)),
                        ),
                      ),
                  },
                  {
                    key: "next",
                    header: RECURRING.columns.next,
                    className: "text-muted tabular-nums",
                    render: (repeat: CustomerInvoiceRepeat) =>
                      repeat.state === "stopped" ? RECURRING.stopped : formatDate(repeat.nextDate, "UTC"),
                  },
                ]}
              />
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
