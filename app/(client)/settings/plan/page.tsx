import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BillingHistory } from "@/components/client/BillingHistory";
import { PlanPaymentPanel } from "@/components/client/PlanPaymentPanel";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { PageHeader } from "@/components/shared/PageHeader";
import type { TenantPlan } from "@/lib/db/types";
import { getClientSession } from "@/lib/auth/session";
import { readPlanLimitState } from "@/lib/db/limits";
import { readModuleProducts } from "@/lib/db/module-store";
import { readTenantPolarIds } from "@/lib/db/billing-subscription";
import { listTenantPaymentOrders, readPaymentGraceState } from "@/lib/db/payments";
import { buildBillingHistoryRows } from "@/lib/payments/billing-history";
import { readPaymentMethodViews } from "@/lib/payments/methods";
import { readPaymentCatalog } from "@/lib/payments/prices";
import { PAYMENT_COPY, paymentScreenModel } from "@/lib/payments/words";
import type { PaymentGraceInfo } from "@/lib/payments/grace";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: PAYMENT_COPY.title };

export default async function PlanPaymentPage() {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;
  if (session.data.role !== "client_admin") notFound();

  const supabase = await getServerSupabase();
  if (!supabase) return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const admin = getAdminSupabase();
  const [catalog, methods, graceRead, ordersRead, productsRead, planStateRead] = await Promise.all([
    readPaymentCatalog(),
    readPaymentMethodViews(),
    admin ? readPaymentGraceState(admin, session.data.tenant.id) : Promise.resolve(null),
    listTenantPaymentOrders(supabase, session.data.tenant.id),
    readModuleProducts(),
    readPlanLimitState(supabase, session.data.tenant.id),
  ]);
  if (!ordersRead.ok) {
    return (
      <ClientPageFailure
        error={ordersRead.error}
        tenantId={session.data.tenant.id}
        module="payments"
      />
    );
  }
  const moduleNames = productsRead.ok
    ? Object.fromEntries(productsRead.data.map((product) => [product.code, product.name]))
    : {};
  const billingRows = buildBillingHistoryRows(ordersRead.data, moduleNames);
  const paidPlanOrder = ordersRead.data.find(
    (order) => order.status === "paid" && order.kind === "plan_upgrade",
  );
  const polarIds = admin ? await readTenantPolarIds(admin, session.data.tenant.id) : null;
  const paidProvider =
    polarIds?.ok && polarIds.data.subscriptionId
      ? "polar"
      : (paidPlanOrder?.provider ?? null);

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
    periodEnd: session.data.tenant.plan_period_end ?? null,
    timezone: session.data.tenant.timezone ?? null,
    planState: planStateRead.ok ? planStateRead.data : null,
    paidProvider,
  });

  return (
    <>
      <PageHeader
        title={PAYMENT_COPY.title}
        description={PAYMENT_COPY.description}
        backHref="/settings"
      />
      <PlanPaymentPanel model={model} />
      <div className="mt-4">
        <BillingHistory
          rows={billingRows}
          timeZone={session.data.tenant.timezone ?? "Asia/Manila"}
        />
      </div>
    </>
  );
}
