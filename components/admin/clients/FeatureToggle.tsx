"use client";

import { toggleTenantModuleFeature } from "@/app/(admin)/admin/clients/actions";
import { OptimisticSwitch } from "@/components/shared/OptimisticSwitch";
import { TOAST_COPY } from "@/lib/toast";

export function FeatureToggle({
  tenantId,
  moduleId,
  featureId,
  featureName,
  businessName,
  enabled,
  disabled = false,
  disabledReason,
}: {
  tenantId: string;
  moduleId: string;
  featureId: string;
  featureName: string;
  businessName: string;
  enabled: boolean;
  disabled?: boolean;
  disabledReason?: string;
}) {
  return (
    <OptimisticSwitch
      label={`${featureName} for this client`}
      value={enabled}
      save={(next) =>
        toggleTenantModuleFeature(tenantId, moduleId, featureId, next)
      }
      successToast={(next) =>
        next
          ? TOAST_COPY.featureOn(featureName, businessName)
          : TOAST_COPY.featureOff(featureName, businessName)
      }
      disabled={disabled}
      disabledReason={disabledReason}
    />
  );
}
