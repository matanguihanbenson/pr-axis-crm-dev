"use client";

import { toggleTenantModule } from "@/app/(admin)/admin/clients/actions";
import { OptimisticSwitch } from "@/components/shared/OptimisticSwitch";
import { TOAST_COPY } from "@/lib/toast";

export function ModuleToggle({
  tenantId,
  moduleId,
  moduleName,
  businessName,
  enabled,
  disabled = false,
  disabledReason,
}: {
  tenantId: string;
  moduleId: string;
  moduleName: string;
  businessName: string;
  enabled: boolean;
  disabled?: boolean;
  disabledReason?: string;
}) {
  return (
    <OptimisticSwitch
      label={`${moduleName} for this client`}
      value={enabled}
      save={(next) => toggleTenantModule(tenantId, moduleId, next)}
      successToast={(next) =>
        next
          ? TOAST_COPY.moduleOn(moduleName, businessName)
          : TOAST_COPY.moduleOff(moduleName, businessName)
      }
      disabled={disabled}
      disabledReason={disabledReason}
      stopPropagation
    />
  );
}
