import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft, Boxes } from "lucide-react";
import { PlatformControls } from "@/components/admin/system/PlatformControls";
import {
  SystemModuleFeatureList,
  type SystemFeatureItem,
} from "@/components/admin/system/SystemModuleFeatureList";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Breadcrumbs } from "@/components/shared/Breadcrumbs";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorBox } from "@/components/shared/ErrorBox";
import { PageHeader } from "@/components/shared/PageHeader";
import { getAdminSession } from "@/lib/auth/session";
import {
  emptyPlatformSettings,
  platformFeatureState,
  platformModuleState,
  readPlatformSettings,
} from "@/lib/db/platform-modules";
import { featureIsAlwaysOn, getModule } from "@/lib/modules";
import { moduleCategoryLabel } from "@/lib/modules/category-label";
import { getAdminSupabase } from "@/lib/supabase/admin";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ moduleId: string }>;
}): Promise<Metadata> {
  const { moduleId } = await params;
  const module = getModule(moduleId);
  return { title: module ? `${module.name} module` : "Module" };
}

function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}

export default async function SystemModulePage({
  params,
}: {
  params: Promise<{ moduleId: string }>;
}) {
  const session = await getAdminSession();
  if (!session.ok) return <ErrorBox error={session.error} showCode />;

  const { moduleId } = await params;
  const module = getModule(moduleId);
  if (!module) notFound();

  const admin = getAdminSupabase();
  if (!admin) return <ErrorBox error={{ code: "CRM_CONFIG_MISSING" }} showCode />;

  const [platformResult, featureRows] = await Promise.all([
    readPlatformSettings(admin),
    admin
      .from("tenant_module_features")
      .select("feature_id")
      .eq("module_id", module.id)
      .eq("enabled", true),
  ]);

  if (!platformResult.ok) return <ErrorBox error={platformResult.error} showCode />;
  if (featureRows.error) {
    return (
      <ErrorBox
        error={{
          code: "CRM_UNAUTHORIZED",
          message: `Feature enablement counts could not be read. ${featureRows.error.message}`,
        }}
        showCode
      />
    );
  }

  const platform = platformResult.data ?? emptyPlatformSettings();
  const platformModule = platformModuleState(platform, module.id);
  const featureCounts = new Map<string, number>();
  for (const row of featureRows.data ?? []) {
    const featureId = row.feature_id as string;
    featureCounts.set(featureId, (featureCounts.get(featureId) ?? 0) + 1);
  }

  const features: SystemFeatureItem[] = module.features.map((feature) => {
    const platformFeature = platformFeatureState(platform, module.id, feature.id);
    return {
      id: feature.id,
      name: feature.name,
      description: feature.description,
      alwaysOn: featureIsAlwaysOn(module.id, feature.id),
      platformEnabled: platformFeature.platformEnabled,
      defaultEnabled: platformFeature.defaultEnabled,
      tenantCount: featureCounts.get(feature.id) ?? 0,
    };
  });
  const alwaysOnCount = features.filter((feature) => feature.alwaysOn).length;
  const platformOffCount = features.filter(
    (feature) => !feature.alwaysOn && !feature.platformEnabled,
  ).length;
  const defaultOnCount = features.filter(
    (feature) => !feature.alwaysOn && feature.platformEnabled && feature.defaultEnabled,
  ).length;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Button
          href="/admin/system"
          variant="secondary"
          size="sm"
          icon={<ArrowLeft className="size-4" aria-hidden />}
        >
          Back
        </Button>
        <Breadcrumbs
          items={[
            { label: "Modules", href: "/admin/system" },
            { label: module.name },
          ]}
        />
      </div>

      <PageHeader
        title={module.name}
        description={module.description}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{moduleCategoryLabel(module.category)}</Badge>
            {module.alwaysOn ? <Badge tone="warn">Always on</Badge> : null}
            <PlatformControls
              moduleId={module.id}
              moduleName={module.name}
              platformEnabled={platformModule.platformEnabled}
              defaultEnabled={platformModule.defaultEnabled}
              alwaysOn={module.alwaysOn}
            />
          </div>
        }
      />

      <Card className="mb-4">
        <CardBody>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Metric label="Features" value={features.length} />
            <Metric label="Always on" value={alwaysOnCount} />
            <Metric label="Off for all clients" value={platformOffCount} />
            <Metric label="New tenants on" value={defaultOnCount} />
          </dl>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Features"
          description="Switch a feature off here and it is off for every client. New tenants follow its default."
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
            <SystemModuleFeatureList
              moduleId={module.id}
              moduleName={module.name}
              features={features}
            />
          )}
        </CardBody>
      </Card>
    </>
  );
}
