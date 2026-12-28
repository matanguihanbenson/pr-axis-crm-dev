import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PaymentRefundPanel } from "@/components/client/payments/PaymentRefundPanel";
import { PageError, PanelError } from "@/components/shared/PageError";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, canSeeMoney, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getPaymentForRefund, refundsOff } from "@/lib/db/customer-payment-refunds";
import { profileNames } from "@/lib/db/profile-names";
import { todayIn } from "@/lib/db/quotes";
import { AppError } from "@/lib/errors";
import { logPageFailure } from "@/lib/errors/page";
import { invoiceMoneyWords } from "@/lib/invoice-words";
import { PAYMENT_REFUND } from "@/lib/payment-refund-words";
import { formatDate } from "@/lib/utils/format";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Payment" };

/**
 * One payment on its own page, where the refund press lives. The tenant comes
 * from the session, so a payment of another business reads as not found.
 */
export default async function PaymentPage({ params }: { params: Promise<{ id: string }> }) {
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

  const payment = await getPaymentForRefund(supabase, tenant.id, id);
  if (!payment.ok) {
    return (
      <PanelError
        failure={await logPageFailure(payment.error, { tenantId: tenant.id, module: "quotes" })}
      />
    );
  }
  if (!payment.data) notFound();

  const row = payment.data;
  const showMoney = canSeeMoney(role);
  const canWrite = can(role, "settings.write");
  const off = await refundsOff(supabase);
  const today = todayIn(tenant.timezone ?? "Asia/Manila");
  const names = row.recordedBy ? await profileNames([row.recordedBy]) : new Map<string, string>();
  const recordedByName = (row.recordedBy ? names.get(row.recordedBy) : null)?.trim() || null;
  const refundedByName = row.refundedBy
    ? ((await profileNames([row.refundedBy])).get(row.refundedBy) ?? null)?.trim() || null
    : null;

  return (
    <>
      <PageHeader
        backHref="/payments"
        breadcrumbs={[
          { label: PAYMENT_REFUND.backToPayments, href: "/payments" },
          { label: row.invoiceNumber || PAYMENT_REFUND.paymentTitle },
        ]}
      />
      <Card className="max-w-2xl">
        <CardHeader
          title={showMoney ? invoiceMoneyWords(row.amountCents, row.currency) : PAYMENT_REFUND.noMoney}
          description={row.clientName ?? undefined}
        />
        <CardBody className="space-y-3">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <div>
              <dt className="text-xs text-muted">Invoice</dt>
              <dd>
                <Link
                  href={`/invoices/${row.invoiceId}`}
                  className="font-medium text-ink underline-offset-2 hover:underline"
                >
                  {row.invoiceNumber || "This invoice"}
                </Link>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Day it arrived</dt>
              <dd className="tabular-nums text-ink">{formatDate(row.paidOn, "UTC")}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">How it arrived</dt>
              <dd className="text-ink">{row.methodWords}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Recorded by</dt>
              <dd className="text-ink wrap-anywhere">
                {recordedByName ?? PAYMENT_REFUND.recorderFallback}
              </dd>
            </div>
          </dl>
          {row.note ? <p className="text-xs text-muted wrap-anywhere">{row.note}</p> : null}
          {refundedByName ? (
            <p className="text-xs text-muted">{PAYMENT_REFUND.refundedBy(refundedByName)}</p>
          ) : null}
          <PaymentRefundPanel
            payment={row}
            refundsOff={off}
            canRefund={showMoney && canWrite}
            today={today}
          />
        </CardBody>
      </Card>
    </>
  );
}
