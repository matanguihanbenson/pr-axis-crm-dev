import { List, ListItem } from "@astryxdesign/core/List";
import { MessageCopy } from "@/components/admin/clients/MessageCopy";
import { ModuleToggle } from "@/components/admin/clients/ModuleToggle";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { MessageCopy as MessageCopyValue, MessageCopyKey } from "@/lib/db/onboarding";
import type { TenantModuleRow } from "@/lib/db/types";
import { MODULES, type ModuleCategory } from "@/lib/modules";

const MODULE_CATEGORY_LABEL: Record<ModuleCategory, string> = {
  core: "Core",
  automation: "Automations",
  communication: "Communication",
  reporting: "Reporting",
};
const MODULE_CATEGORIES: ModuleCategory[] = ["core", "automation", "communication", "reporting"];
const COPY_KEY: Record<string, MessageCopyKey> = {
  missed_call: "missedCallCopy",
  instant_reply: "instantReplyCopy",
};

function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-control border border-hairline px-1.5 py-0.5 text-[10px] leading-4 text-muted">
      {children}
    </span>
  );
}

export function ModulesCard({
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
      <CardBody>
        {MODULE_CATEGORIES.map((category) => {
          const group = MODULES.filter((module) => module.category === category);
          if (group.length === 0) return null;
          const onCount = group.filter((module) => isOn(module.id, module.alwaysOn)).length;

          return (
            <section key={category} className="border-t border-hairline first:border-t-0">
              <div className="flex items-center justify-between gap-3 pb-1 pt-5">
                <h3 className="text-[11px] font-medium uppercase tracking-wide text-muted">
                  {MODULE_CATEGORY_LABEL[category]}
                </h3>
                <span className="text-[11px] tabular-nums text-muted">
                  {onCount} of {group.length} on
                </span>
              </div>
              <List hasDividers density="spacious" edge="flush">
                {group.map((module) => {
                  const copyKey = COPY_KEY[module.id];
                  return (
                    <ListItem
                      key={module.id}
                      align="start"
                      label={
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-sm text-ink">{module.name}</span>
                          {module.alwaysOn ? <Tag>Always on</Tag> : null}
                          {!module.defaultEnabled ? <Tag>Add-on</Tag> : null}
                        </span>
                      }
                      description={
                        <span className="block max-w-2xl space-y-2">
                          <span className="block text-xs leading-relaxed text-muted">
                            {module.description}
                          </span>
                          {copyKey ? (
                            <MessageCopy
                              tenantId={tenantId}
                              copyKey={copyKey}
                              copy={messageCopy[copyKey]}
                            />
                          ) : null}
                        </span>
                      }
                      endContent={
                        module.alwaysOn ? null : (
                          <ModuleToggle
                            tenantId={tenantId}
                            moduleId={module.id}
                            moduleName={module.name}
                            businessName={businessName}
                            enabled={isOn(module.id, module.alwaysOn)}
                          />
                        )
                      }
                    />
                  );
                })}
              </List>
            </section>
          );
        })}
      </CardBody>
    </Card>
  );
}
