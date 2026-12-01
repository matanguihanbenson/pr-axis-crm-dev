"use client";

import {
  setPlatformFeatureNewTenantDefault,
  setPlatformModuleNewTenantDefault,
  togglePlatformFeature,
  togglePlatformModule,
} from "@/app/(admin)/admin/clients/actions";
import { OptimisticSwitch } from "@/components/shared/OptimisticSwitch";
import { TOAST_COPY } from "@/lib/toast";

type PlatformControlProps = {
  moduleId: string;
  moduleName: string;
  featureId?: string;
  featureName?: string;
  platformEnabled: boolean;
  defaultEnabled: boolean;
  alwaysOn?: boolean;
};

/**
 * The platform switches for one module or feature. The two controls are
 * independent: one decides every client now, the other only new tenants.
 */
export function PlatformControls({
  moduleId,
  moduleName,
  featureId,
  featureName,
  platformEnabled,
  defaultEnabled,
  alwaysOn = false,
}: PlatformControlProps) {
  const label = featureName ?? moduleName;

  const savePlatform = (next: boolean) =>
    featureId
      ? togglePlatformFeature(moduleId, featureId, next)
      : togglePlatformModule(moduleId, next);
  const saveDefault = (next: boolean) =>
    featureId
      ? setPlatformFeatureNewTenantDefault(moduleId, featureId, next)
      : setPlatformModuleNewTenantDefault(moduleId, next);
  const platformOn = featureId ? TOAST_COPY.featureOn : TOAST_COPY.moduleOn;
  const platformOff = featureId ? TOAST_COPY.featureOff : TOAST_COPY.moduleOff;
  const platformToast = (next: boolean) =>
    (next ? platformOn : platformOff)(label, "all clients");

  return (
    <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
      {alwaysOn ? null : (
        <OptimisticSwitch
          label={`All clients: ${label}`}
          caption="All clients"
          value={platformEnabled}
          save={savePlatform}
          successToast={platformToast}
        />
      )}
      <OptimisticSwitch
        label={`New tenants: ${label}`}
        caption="New tenants"
        value={defaultEnabled}
        save={saveDefault}
        successToast={(next) => TOAST_COPY.newTenantDefault(label, next)}
      />
    </div>
  );
}
