import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ModuleStore } from "@/components/client/ModuleStore";
import { ClientPageFailure } from "@/components/shared/ClientFailure";
import { PageHeader } from "@/components/shared/PageHeader";
import { getClientSession } from "@/lib/auth/session";
import { planFeatureRefusal } from "@/lib/db/limits";
import { readModuleEntitlements, readModuleProducts } from "@/lib/db/module-store";
import { buildModuleStoreItems, MODULE_STORE_PAGE } from "@/lib/module-store";
import { planModuleIds } from "@/lib/modules";
import { readPaymentMethodViews } from "@/lib/payments/methods";
import { PAYMENT_COPY } from "@/lib/payments/words";
import { PLAN_LABEL } from "@/lib/plans";
import { getServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: MODULE_STORE_PAGE.title };

export default async function ModuleStorePage() {
  const session = await getClientSession();
  if (!session.ok) return <ClientPageFailure error={session.error} />;
  if (session.data.role !== "client_admin") notFound();

  const supabase = await getServerSupabase();
  if (!supabase) return <ClientPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const { tenant } = session.data;
  const [products, entitlements, planRefusal, methods] = await Promise.all([
    readModuleProducts(),
    readModuleEntitlements(tenant.id),
    planFeatureRefusal(supabase, tenant.id, "store"),
    readPaymentMethodViews(),
  ]);

  if (!products.ok) {
    return (
      <ClientPageFailure error={products.error} tenantId={tenant.id} module="payments" />
    );
  }
  if (!entitlements.ok) {
    return (
      <ClientPageFailure error={entitlements.error} tenantId={tenant.id} module="payments" />
    );
  }

  const polar = methods.find((method) => method.id === "polar");
  const paymentMethodLine =
    polar && !polar.enabled
      ? PAYMENT_COPY.methodUnavailable
      : polar?.enabled && !polar.configured
        ? (polar.missingLine ?? PAYMENT_COPY.noMethod)
        : !polar
          ? PAYMENT_COPY.methodUnavailable
          : null;

  const items = buildModuleStoreItems({
    products: products.data,
    ownedCodes: entitlements.data.map((entitlement) => entitlement.moduleCode),
    includedCodes: planModuleIds(),
    planName: PLAN_LABEL[tenant.plan],
    planRefusal,
    paymentMethodLine,
  });

  return (
    <>
      <PageHeader
        title={MODULE_STORE_PAGE.title}
        description={MODULE_STORE_PAGE.description}
        backHref="/settings"
      />
      <ModuleStore items={items} />
    </>
  );
}
