import {
  ClientModulesExplorer,
  type ClientModuleItem,
} from "@/components/admin/clients/ClientModulesExplorer";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { MessageCopy as MessageCopyValue, MessageCopyKey } from "@/lib/db/onboarding";
import type { TenantModuleRow } from "@/lib/db/types";
import { emptyPlatformSettings, platformModuleState, readPlatformSettings } from "@/lib/db/platform-modules";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { MODULES } from "@/lib/modules";

const COPY_KEY: Record<string, MessageCopyKey> = {
  missed_call: "missedCallCopy",
  instant_reply: "instantReplyCopy",
};

export async function ModulesCard({
  tenantId,
  businessName,
  modules,
  messageCopy,
}: {
  tenantId: string;
  businessName: string;
  modules: TenantModuleRow[];
  messageCopy: MessageCopyValue;
}) {
  const enabled = new Map(modules.map((row) => [row.module_id, row.enabled]));
  const isOn = (id: string, alwaysOn: boolean) => alwaysOn || (enabled.get(id) ?? false);
  const admin = getAdminSupabase();
  const platformSettings = admin ? await readPlatformSettings(admin) : null;
  const platform = platformSettings?.ok ? platformSettings.data : emptyPlatformSettings();

  const items: ClientModuleItem[] = MODULES.map((module) => ({
    id: module.id,
    name: module.name,
    description: module.description,
    category: module.category,
    alwaysOn: module.alwaysOn,
    defaultEnabled: module.defaultEnabled,
    featureCount: module.features.length,
    enabled: enabled.get(module.id) ?? false,
    platformEnabled: platformModuleState(platform, module.id).platformEnabled,
    copyKey: COPY_KEY[module.id] ?? null,
    searchText: [
      module.name,
      module.description,
      ...module.features.map((feature) => feature.name),
    ]
      .join(" ")
      .toLowerCase(),
  }));

  return (
    <Card>
      <CardHeader
        title="Modules"
        description="What this client's app shows and runs."
        info={
          <InfoPopover
            title="Modules"
            label="modules"
            body="Switch a module on or off for this client only. Switching one off hides it and leaves every other module working. Its data is kept, so switching it back on restores it. Core CRM is always on."
          />
        }
        action={
          <span className="text-xs tabular-nums text-muted">
            {MODULES.filter((module) => isOn(module.id, module.alwaysOn)).length} of {MODULES.length} on
          </span>
        }
      />
      <CardBody flush>
        <ClientModulesExplorer
          tenantId={tenantId}
          businessName={businessName}
          modules={items}
          messageCopy={messageCopy}
        />
      </CardBody>
    </Card>
  );
}
