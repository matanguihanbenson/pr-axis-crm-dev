import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BillingHistory } from "@/components/client/BillingHistory";
import { PlanBusinessCard } from "@/components/client/PlanBusinessCard";
import { PlanLiveCard } from "@/components/client/PlanLiveCard";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { PageHeader } from "@/components/shared/PageHeader";
import type { TenantPlan } from "@/lib/db/types";
import { getClientSession } from "@/lib/auth/session";
import { readBusinessPlans } from "@/lib/db/membership";
import { readPlanLimitState } from "@/lib/db/limits";
import { readModuleProducts } from "@/lib/db/module-store";
import { readTenantPolarIds } from "@/lib/db/billing-subscription";
import { listTenantPaymentOrders, readPaymentGraceState } from "@/lib/db/payments";
import { buildBillingHistoryRows } from "@/lib/payments/billing-history";
import { buildPlanBusinessContext } from "@/lib/plan-businesses";
import { readPaymentMethodViews } from "@/lib/payments/methods";
import { readPlanPageInputs } from "@/lib/payments/plan-page";
import { readPaymentCatalog } from "@/lib/payments/prices";
import { PAYMENT_COPY, type PaymentCatalog } from "@/lib/payments/words";
import type { PaymentGraceInfo } from "@/lib/payments/grace";
import type { PaymentMethodView, PaymentProviderId } from "@/lib/payments/types";
import type { PlanLimitState } from "@/lib/limits";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: PAYMENT_COPY.title };

type PlanCardInput = {
  currentPlan: TenantPlan;
  catalog: PaymentCatalog;
  configured: boolean;
  methods: PaymentMethodView[];
  grace: PaymentGraceInfo | null;
  scheduledPlan: string | null;
  scheduledPlanAt: string | null;
  periodEnd: string | null;
  timezone: string | null;
  planState: PlanLimitState | null;
  storedProvider: PaymentProviderId | null;
};

export default async function PlanPaymentPage() {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;
  if (session.data.role !== "client_admin") notFound();

  const supabase = await getServerSupabase();
  if (!supabase) return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const admin = getAdminSupabase();
  const tenant = session.data.tenant;
  const ownedBusinesses = (session.data.businesses ?? []).filter(
    (business) => business.role === "client_admin",
  );
  const showBusinessContext = session.data.role === "client_admin" && ownedBusinesses.length > 1;
  const [planInputs, businessPlans] = await Promise.all([
    readPlanPageInputs({
      catalog: () => readPaymentCatalog(),
      methods: () => readPaymentMethodViews(),
      graceRead: () => (admin ? readPaymentGraceState(admin, tenant.id) : Promise.resolve(null)),
      ordersRead: () => listTenantPaymentOrders(supabase, tenant.id),
      productsRead: () => readModuleProducts(),
      planStateRead: () => readPlanLimitState(supabase, tenant.id),
      polarIds: () => (admin ? readTenantPolarIds(admin, tenant.id) : Promise.resolve(null)),
    }),
    showBusinessContext && admin
      ? readBusinessPlans(
          admin,
          ownedBusinesses.map((business) => business.tenantId),
        )
      : Promise.resolve(null),
  ]);
  const { catalog, methods, graceRead, ordersRead, productsRead, planStateRead, polarIds } =
    planInputs;
  if (!ordersRead.ok) {
    return (
      <ClientPageFailure error={ordersRead.error} tenantId={tenant.id} module="payments" />
    );
  }
  const moduleNames = productsRead.ok
    ? Object.fromEntries(productsRead.data.map((product) => [product.code, product.name]))
    : {};
  const billingRows = buildBillingHistoryRows(ordersRead.data, moduleNames);
  const paidPlanOrder = ordersRead.data.find(
    (order) => order.status === "paid" && order.kind === "plan_upgrade",
  );
  const storedProvider: PaymentProviderId | null =
    polarIds?.ok && polarIds.data.subscriptionId ? "polar" : (paidPlanOrder?.provider ?? null);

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

  const cardInput: PlanCardInput = {
    currentPlan: graceInfo?.plan ?? tenant.plan,
    catalog,
    configured: methods.some((method) => method.available),
    methods,
    grace: graceInfo,
    scheduledPlan: tenant.scheduled_plan ?? null,
    scheduledPlanAt: tenant.scheduled_plan_at ?? null,
    periodEnd: tenant.plan_period_end ?? null,
    timezone: tenant.timezone ?? null,
    planState: planStateRead.ok ? planStateRead.data : null,
    storedProvider,
  };

  const businessContext = buildPlanBusinessContext({
    role: session.data.role,
    activeTenantId: tenant.id,
    activeBusinessName: tenant.business_name,
    currentPlan: cardInput.currentPlan,
    businesses: session.data.businesses ?? [],
    plans: businessPlans?.ok ? businessPlans.data : {},
  });

  return (
    <>
      <PageHeader
        title={PAYMENT_COPY.title}
        description={PAYMENT_COPY.description}
        backHref="/settings"
      />
      {businessContext ? (
        <div className="mb-4">
          <PlanBusinessCard context={businessContext} />
        </div>
      ) : null}
      <PlanLiveCard input={cardInput} />
      <div className="mt-4">
        <BillingHistory
          rows={billingRows}
          timeZone={tenant.timezone ?? "Asia/Manila"}
        />
      </div>
    </>
  );
}
