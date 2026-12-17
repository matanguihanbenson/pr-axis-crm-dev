import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlanPaymentPanel } from "@/components/client/PlanPaymentPanel";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { PageHeader } from "@/components/shared/PageHeader";
import type { TenantPlan } from "@/lib/db/types";
import { getClientSession } from "@/lib/auth/session";
import { readPaymentGraceState } from "@/lib/db/payments";
import { readPaymentMethodViews } from "@/lib/payments/methods";
import { readPaymentCatalog } from "@/lib/payments/prices";
import { PAYMENT_COPY, paymentScreenModel } from "@/lib/payments/words";
import type { PaymentGraceInfo } from "@/lib/payments/grace";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: PAYMENT_COPY.title };

export default async function PlanPaymentPage() {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;
  if (session.data.role !== "client_admin") notFound();

  const admin = getAdminSupabase();
  const [catalog, methods, graceRead] = await Promise.all([
    readPaymentCatalog(),
    readPaymentMethodViews(),
    admin ? readPaymentGraceState(admin, session.data.tenant.id) : Promise.resolve(null),
  ]);

  const graceInfo: PaymentGraceInfo | null =
    graceRead && graceRead.ok
      ? {
          state: graceRead.data.state,
          plan: graceRead.data.plan as TenantPlan,
          failedAt: graceRead.data.failedAt,
          graceEndsAt: graceRead.data.graceEndsAt,
          restorePlan: (graceRead.data.restorePlan as TenantPlan | null) ?? null,
          daysLeft: graceRead.data.daysLeft,
          readOnlyAt: graceRead.data.readOnlyAt,
        }
      : null;

  const model = paymentScreenModel({
    currentPlan: graceInfo?.plan ?? session.data.tenant.plan,
    catalog,
    configured: methods.some((method) => method.available),
    methods,
    grace: graceInfo,
    scheduledPlan: session.data.tenant.scheduled_plan ?? null,
    scheduledPlanAt: session.data.tenant.scheduled_plan_at ?? null,
    timezone: session.data.tenant.timezone ?? null,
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
