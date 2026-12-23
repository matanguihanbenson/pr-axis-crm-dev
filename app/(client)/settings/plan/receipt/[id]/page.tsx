import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { getClientSession } from "@/lib/auth/session";
import { readModuleProduct } from "@/lib/db/module-store";
import { readPaymentOrder } from "@/lib/db/payments";
import { billingItemLabel, billingStatusLabel } from "@/lib/payments/billing-history";
import { paymentMoneyWithCurrency } from "@/lib/payments/plan-change";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Receipt" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function ReceiptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;
  if (session.data.role !== "client_admin") notFound();

  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await getServerSupabase();
  if (!supabase) return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const result = await readPaymentOrder(supabase, session.data.tenant.id, id);
  if (!result.ok) {
    return (
      <ClientPageFailure
        error={result.error}
        tenantId={session.data.tenant.id}
        module="payments"
      />
    );
  }
  const order = result.data;
  if (!order || order.status !== "paid") notFound();

  const moduleNames: Record<string, string> = {};
  if (order.kind === "module_purchase" && order.moduleCode) {
    const product = await readModuleProduct(order.moduleCode);
    if (product.ok && product.data) moduleNames[order.moduleCode] = product.data.name;
  }

  const timeZone = session.data.tenant.timezone ?? "Asia/Manila";
  const paidDate = order.paidAt ?? order.createdAt;

  return (
    <>
      <PageHeader
        title="Receipt"
        description="Payment receipt for this business."
        backHref="/settings/plan"
      />
      <Card>
        <CardHeader title={session.data.tenant.business_name} description="Payment receipt" />
        <CardBody className="border-t border-hairline">
          <dl className="grid gap-3 text-sm">
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-muted">Date</dt>
              <dd className="text-ink">{formatDate(paidDate, timeZone)}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-muted">For</dt>
              <dd className="text-ink">{billingItemLabel(order, moduleNames)}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-muted">Amount</dt>
              <dd className="tabular-nums text-ink">
                {paymentMoneyWithCurrency(order.amountCents, order.currency)}
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-muted">Status</dt>
              <dd className="text-ink">{billingStatusLabel(order.status)}</dd>
            </div>
            {order.reference ? (
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-muted">Payment reference</dt>
                <dd className="wrap-anywhere text-ink">{order.reference}</dd>
              </div>
            ) : null}
          </dl>
        </CardBody>
      </Card>
    </>
  );
}
