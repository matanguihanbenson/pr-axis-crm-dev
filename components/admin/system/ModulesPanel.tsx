import { Boxes } from "lucide-react";
import { AdminPanelFailure } from "@/components/admin/AdminFailure";
import { ModulesExplorer } from "@/components/admin/system/ModulesExplorer";
import type { ModuleCardData } from "@/components/admin/system/ModuleSummaryCard";
import { EmptyState } from "@/components/shared/EmptyState";
import { readModuleRunHealth } from "@/lib/db/module-health";
import {
  emptyPlatformSettings,
  platformFeatureState,
  platformModuleState,
  readPlatformSettings,
} from "@/lib/db/platform-modules";
import { MODULES, featureIsAlwaysOn } from "@/lib/modules";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";

export async function ModulesPanel() {
  const supabase = await getServerSupabase();
  if (!supabase) return <AdminPanelFailure error={{ code: "CRM_CONFIG_MISSING" }} module="system" />;

  const admin = getAdminSupabase();
  if (!admin) return <AdminPanelFailure error={{ code: "CRM_CONFIG_MISSING" }} module="system" />;

  const [modules, platformResult] = await Promise.all([
    supabase.from("tenant_modules").select("module_id").eq("enabled", true),
    readPlatformSettings(admin),
  ]);

  if (modules.error) {
    return (
      <AdminPanelFailure
        error={{
          code: "CRM_UNAUTHORIZED",
          message: `Module enablement counts could not be read. ${modules.error.message}`,
        }}
        module="system"
      />
    );
  }
  if (!platformResult.ok) return <AdminPanelFailure error={platformResult.error} module="system" />;

  const platform = platformResult.data ?? emptyPlatformSettings();
  const health = await readModuleRunHealth(admin, "daily");
  if (!health.ok) return <AdminPanelFailure error={health.error} module="system" />;

  const moduleCounts = new Map<string, number>();
  for (const row of modules.data ?? []) {
    const id = row.module_id as string;
    moduleCounts.set(id, (moduleCounts.get(id) ?? 0) + 1);
  }

  if (MODULES.length === 0) {
    return (
      <div className="rounded-card border border-hairline bg-surface p-5">
        <EmptyState
          icon={Boxes}
          title="No modules registered"
          description="Add one to lib/modules.ts."
        />
      </div>
    );
  }

  const cards: ModuleCardData[] = MODULES.map((module) => {
    const platformModule = platformModuleState(platform, module.id);
    const activeFeatures = module.features.filter(
      (feature) =>
        featureIsAlwaysOn(module.id, feature.id) ||
        (platformModule.platformEnabled &&
          platformFeatureState(platform, module.id, feature.id).platformEnabled),
    ).length;

    return {
      id: module.id,
      name: module.name,
      description: module.description,
      category: module.category,
      alwaysOn: module.alwaysOn,
      platformEnabled: platformModule.platformEnabled,
      defaultEnabled: platformModule.defaultEnabled,
      featureCount: module.features.length,
      activeFeatures,
      inactiveFeatures: module.features.length - activeFeatures,
      tenantCount: moduleCounts.get(module.id) ?? 0,
    };
  });

  return <ModulesExplorer modules={cards} initialHealth={health.data} />;
}
