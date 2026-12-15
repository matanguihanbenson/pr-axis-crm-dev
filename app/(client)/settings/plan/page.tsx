import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlanPaymentPanel } from "@/components/client/PlanPaymentPanel";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { PageHeader } from "@/components/shared/PageHeader";
import { getClientSession } from "@/lib/auth/session";
import { readPaymentMethodViews } from "@/lib/payments/methods";
import { readPaymentCatalog } from "@/lib/payments/prices";
import { PAYMENT_COPY, paymentScreenModel } from "@/lib/payments/words";

export const metadata: Metadata = { title: PAYMENT_COPY.title };

export default async function PlanPaymentPage() {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;
  if (session.data.role !== "client_admin") notFound();

  const [catalog, methods] = await Promise.all([
    readPaymentCatalog(),
    readPaymentMethodViews(),
  ]);
  const model = paymentScreenModel({
    currentPlan: session.data.tenant.plan,
    catalog,
    configured: methods.some((method) => method.available),
    methods,
  });

  return (
    <>
      <PageHeader
        title={PAYMENT_COPY.title}
        description={PAYMENT_COPY.description}
        backHref="/settings"
      />
      <PlanPaymentPanel model={model} />
    </>
  );
}
