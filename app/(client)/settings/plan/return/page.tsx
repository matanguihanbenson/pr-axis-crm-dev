import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { PageHeader } from "@/components/shared/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { getClientSession } from "@/lib/auth/session";
import { readPaymentOrder } from "@/lib/db/payments";
import { MODULE_STORE_COPY } from "@/lib/payments/module-store";
import type { PaymentOrder } from "@/lib/payments/types";
import { PAYMENT_COPY } from "@/lib/payments/words";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: PAYMENT_COPY.title };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * The return page only reads the order from the database. It never marks an
 * order paid; the signed webhook is the only path that does that.
 */
export default async function PaymentReturnPage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string }>;
}) {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;
  if (session.data.role !== "client_admin") notFound();

  const params = await searchParams;
  const orderId = typeof params.order === "string" ? params.order.trim() : "";

  let order: PaymentOrder | null = null;
  if (UUID.test(orderId)) {
    const supabase = await getServerSupabase();
    if (!supabase) {
      return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;
    }
    const result = await readPaymentOrder(supabase, session.data.tenant.id, orderId);
    if (!result.ok) {
      return (
        <ClientPageFailure
          error={result.error}
          tenantId={session.data.tenant.id}
          module="payments"
        />
      );
    }
    order = result.data;
  }

  let title: string = PAYMENT_COPY.returnMissing;
  let body = "";
  if (order?.status === "paid") {
    title = PAYMENT_COPY.returnPaidTitle;
    body =
      order.kind === "slot"
        ? PAYMENT_COPY.returnPaidSlotBody
        : order.kind === "module_purchase"
          ? MODULE_STORE_COPY.returnPaidBody
          : PAYMENT_COPY.returnPaidPlanBody;
  } else if (order?.status === "failed") {
    title = PAYMENT_COPY.returnFailedTitle;
    body = PAYMENT_COPY.returnFailedBody;
  } else if (order) {
    title = PAYMENT_COPY.returnPendingTitle;
    body = PAYMENT_COPY.returnPendingBody;
  }

  return (
    <>
      <PageHeader
        title={PAYMENT_COPY.title}
        description="Payment status"
        backHref="/settings/plan"
      />
      <Card>
        <CardHeader title={title} />
        <CardBody className="space-y-3 border-t border-hairline pt-4">
          {body ? <p className="text-sm text-muted">{body}</p> : null}
          <Button href="/settings/plan" variant="secondary">
            {PAYMENT_COPY.back}
          </Button>
        </CardBody>
      </Card>
    </>
  );
}
