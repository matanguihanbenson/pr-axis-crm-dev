import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { InvoiceTimelineLines } from "@/components/client/invoices/InvoiceHistoryCard";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { canSeeMoney, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getCustomerInvoice } from "@/lib/db/customer-invoices";
import { todayIn } from "@/lib/db/quotes";
import { listCustomerInvoiceReminders } from "@/lib/db/customer-invoice-reminders";
import { getInvoiceOverview } from "@/lib/db/invoice-overview";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { INVOICE_TIMELINE } from "@/lib/invoice-words";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDayMonth } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Invoice history" };

export default async function InvoiceHistoryPage({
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

  const { tenant, role, userId } = session.data;
  if (!isClientRole(role) || !canSeeMoney(role)) notFound();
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
  const invoice = await getCustomerInvoice(supabase, tenant.id, id, todayIn(timeZone));
  if (!invoice.ok) {
    return (
      <PanelError
        failure={await logPageFailure(invoice.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  if (!invoice.data) notFound();

  const data = invoice.data;
  const reminders = await listCustomerInvoiceReminders(supabase, tenant.id, data.id);
  if (!reminders.ok) {
    return (
      <PanelError
        failure={await logPageFailure(reminders.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }

  const overview = await getInvoiceOverview(supabase, tenant.id, data, reminders.data, userId);
  if (!overview.ok) {
    return (
      <PanelError
        failure={await logPageFailure(overview.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }

  return (
    <>
      <PageHeader
        backHref={`/invoices/${data.id}`}
        breadcrumbs={[
          { label: "Invoices", href: "/invoices" },
          { label: data.number, href: `/invoices/${data.id}` },
          { label: INVOICE_TIMELINE.title },
        ]}
      />
      <Card>
        <CardHeader
          title={INVOICE_TIMELINE.title}
          description={`${data.number} · newest first.`}
        />
        <CardBody className="border-t border-hairline">
          {data.state === "draft" ? (
            <p className="text-sm text-ink">
              {INVOICE_TIMELINE.draft}
              <span className="tabular-nums text-muted">
                {" "}
                · {formatDayMonth(data.issueDate, timeZone)}
              </span>
            </p>
          ) : overview.data.activity.length === 0 ? (
            <p className="text-xs text-muted">{INVOICE_TIMELINE.draftNothing}</p>
          ) : (
            <InvoiceTimelineLines entries={overview.data.activity} timeZone={timeZone} />
          )}
        </CardBody>
      </Card>
    </>
  );
}
