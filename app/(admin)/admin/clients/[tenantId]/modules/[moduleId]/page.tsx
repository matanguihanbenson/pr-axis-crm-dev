import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Boxes } from "lucide-react";
import { AdminPageFailure } from "@/components/admin/AdminFailure";
import {
  ClientModuleFeatureList,
  type ClientFeatureItem,
} from "@/components/admin/clients/ClientModuleFeatureList";
import { BookingCapacityForm } from "@/components/admin/clients/BookingCapacityForm";
import { ModuleToggle } from "@/components/admin/clients/ModuleToggle";
import { RestoreFeaturesButton } from "@/components/admin/clients/RestoreFeaturesButton";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { getAdminSession } from "@/lib/auth/session";
import { listTenantModuleFeatures } from "@/lib/db/module-features";
import { listTenantModules } from "@/lib/db/modules";
import {
  emptyPlatformSettings,
  platformFeatureState,
  platformModuleState,
  readPlatformSettings,
} from "@/lib/db/platform-modules";
import { getTenantById } from "@/lib/db/tenants";
import { featureIsAlwaysOn, getModule } from "@/lib/modules";
import { moduleCategoryLabel } from "@/lib/modules/category-label";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ moduleId: string }>;
}): Promise<Metadata> {
  const { moduleId } = await params;
  const module = getModule(moduleId);
  return { title: module ? `${module.name} features` : "Module features" };
}

const PLATFORM_OFF_NOTE = "Switched off for all clients in System → Modules.";
const MODULE_OFF_NOTE = "This module is off. Turn it on to change its features.";

function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <div>
      <dt className="text-[0.625rem] uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}

export default async function ModuleSettingsPage({
  params,
}: {
  params: Promise<{ tenantId: string; moduleId: string }>;
}) {
  const session = await getAdminSession();
  if (!session.ok) return <AdminPageFailure error={session.error} />;

  const { tenantId, moduleId } = await params;
  const module = getModule(moduleId);
  if (!module) notFound();

  const supabase = await getServerSupabase();
  if (!supabase) return <AdminPageFailure error={{ code: "CRM_CONFIG_MISSING" }} />;

  const tenant = await getTenantById(supabase, tenantId);
  if (!tenant.ok) return <AdminPageFailure error={tenant.error} />;
  if (!tenant.data) notFound();

  const tenantRecord = tenant.data;

  const [modules, featureRows] = await Promise.all([
    listTenantModules(supabase, tenantId),
    listTenantModuleFeatures(supabase, tenantId),
  ]);
  if (!modules.ok) return <AdminPageFailure error={modules.error} tenantId={tenantId} />;
  if (!featureRows.ok) return <AdminPageFailure error={featureRows.error} tenantId={tenantId} />;

  const admin = getAdminSupabase();
  const platformResult = admin ? await readPlatformSettings(admin) : null;
  if (platformResult && !platformResult.ok) {
    return <AdminPageFailure error={platformResult.error} />;
  }
  const platform = platformResult?.ok
    ? platformResult.data
    : emptyPlatformSettings();

  const moduleRow = modules.data.find((row) => row.module_id === module.id);
  const moduleOn = module.alwaysOn || moduleRow?.enabled === true;
  const platformModule = platformModuleState(platform, module.id);
  const overrides = new Map(
    featureRows.data
      .filter((row) => row.module_id === module.id)
      .map((row) => [row.feature_id, row.enabled]),
  );
  const hasOverrides = overrides.size > 0;

  const features: ClientFeatureItem[] = module.features.map((feature) => {
    const platformFeature = platformFeatureState(platform, module.id, feature.id);
    const alwaysOn = featureIsAlwaysOn(module.id, feature.id);
    const enabled = alwaysOn
      ? true
      : (overrides.get(feature.id) ?? feature.defaultEnabled);
    const disabledReason = !platformModule.platformEnabled
      ? PLATFORM_OFF_NOTE
      : !platformFeature.platformEnabled
        ? PLATFORM_OFF_NOTE
        : !moduleOn
          ? MODULE_OFF_NOTE
          : undefined;

    return {
      id: feature.id,
      name: feature.name,
      description: feature.description,
      alwaysOn,
      enabled,
      disabledReason,
    };
  });
  const onCount = features.filter((feature) => feature.alwaysOn || feature.enabled).length;
  const offCount = features.length - onCount;
  const platformOffCount = module.features.filter(
    (feature) => !platformFeatureState(platform, module.id, feature.id).platformEnabled,
  ).length;

  return (
    <>
      <PageHeader
        title={module.name}
        description={module.description}
        backHref={`/admin/clients/${tenantId}?tab=modules`}
        breadcrumbs={[
          { label: "Clients", href: "/admin/clients" },
          { label: tenantRecord.business_name, href: `/admin/clients/${tenantId}` },
          { label: "Modules", href: `/admin/clients/${tenantId}?tab=modules` },
          { label: module.name },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{moduleCategoryLabel(module.category)}</Badge>
            {module.alwaysOn ? (
              <Badge tone="warn">Always on</Badge>
            ) : (
              <ModuleToggle
                tenantId={tenantId}
                moduleId={module.id}
                moduleName={module.name}
                businessName={tenantRecord.business_name}
                enabled={moduleOn}
                disabled={!platformModule.platformEnabled}
                disabledReason={PLATFORM_OFF_NOTE}
              />
            )}
          </div>
        }
      />

      {!platformModule.platformEnabled ? (
        <p className="mb-4 rounded-control border border-hairline bg-raised px-3 py-2 text-sm text-muted">
          {PLATFORM_OFF_NOTE}
        </p>
      ) : !moduleOn ? (
        <p className="mb-4 rounded-control border border-hairline bg-raised px-3 py-2 text-sm text-muted">
          {MODULE_OFF_NOTE}
        </p>
      ) : null}

      {module.id === "booking_page" ? (
        <div className="mb-4">
          <BookingCapacityForm tenant={tenantRecord} />
        </div>
      ) : null}

      <Card className="mb-4">
        <CardBody>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Metric label="Features" value={features.length} />
            <Metric label="On for client" value={onCount} />
            <Metric label="Off for client" value={offCount} />
            <Metric label="Customized" value={overrides.size} />
          </dl>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Features"
          description="Turn an individual feature on or off for this client."
          action={
            platformOffCount > 0 ? (
              <Badge tone="danger">
                {platformOffCount} off for all clients
              </Badge>
            ) : undefined
          }
        />
        <CardBody flush>
          {features.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={Boxes}
                title="This module has no individual features yet."
                description="It is either on or off."
              />
            </div>
          ) : (
            <ClientModuleFeatureList
              tenantId={tenantId}
              moduleId={module.id}
              moduleName={module.name}
              businessName={tenantRecord.business_name}
              features={features}
            />
          )}
        </CardBody>
      </Card>

      {features.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted" aria-live="polite">
            {onCount} on, {offCount} off
          </p>
          <RestoreFeaturesButton
            tenantId={tenantId}
            moduleId={module.id}
            moduleName={module.name}
            disabled={
              !hasOverrides ||
              !platformModule.platformEnabled ||
              !moduleOn
            }
          />
        </div>
      ) : null}
    </>
  );
}
