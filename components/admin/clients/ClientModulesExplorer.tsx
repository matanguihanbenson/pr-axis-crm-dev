"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { SearchX } from "lucide-react";
import { MessageCopy } from "@/components/admin/clients/MessageCopy";
import { ModuleToggle } from "@/components/admin/clients/ModuleToggle";
import { EmptyState } from "@/components/shared/EmptyState";
import { SearchField } from "@/components/shared/SearchField";
import { Button } from "@/components/ui/Button";
import type {
  MessageCopy as MessageCopyValue,
  MessageCopyKey,
} from "@/lib/db/onboarding";
import { MODULE_CATEGORIES, type ModuleCategory } from "@/lib/modules";
import { moduleCategoryLabel } from "@/lib/modules/category-label";

export type ClientModuleItem = {
  id: string;
  name: string;
  description: string;
  category: ModuleCategory;
  alwaysOn: boolean;
  defaultEnabled: boolean;
  featureCount: number;
  enabled: boolean;
  platformEnabled: boolean;
  copyKey: MessageCopyKey | null;
  searchText: string;
};

function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-control border border-hairline px-1.5 py-0.5 text-[0.625rem] leading-4 text-muted">
      {children}
    </span>
  );
}

export function ClientModulesExplorer({
  tenantId,
  businessName,
  modules,
  messageCopy,
}: {
  tenantId: string;
  businessName: string;
  modules: ClientModuleItem[];
  messageCopy: MessageCopyValue;
}) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();

  const visible = useMemo(
    () =>
      query
        ? modules.filter((module) => module.searchText.includes(query))
        : modules,
    [modules, query],
  );

  const groups = useMemo(
    () =>
      MODULE_CATEGORIES.map((category) => ({
        category,
        modules: visible.filter((module) => module.category === category),
      })).filter((group) => group.modules.length > 0),
    [visible],
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 border-b border-hairline px-5 py-3">
        <SearchField
          label="Search modules"
          value={search}
          onChange={setSearch}
          placeholder="Search modules"
          className="min-w-56 flex-1"
        />
        <span className="text-[0.6875rem] tabular-nums text-muted" aria-live="polite">
          {visible.length} of {modules.length} modules
        </span>
      </div>

      {groups.length === 0 ? (
        <EmptyState
          compact
          icon={SearchX}
          title="No modules match this search."
          description="Try a module name or what it does."
          action={
            <Button size="sm" variant="secondary" onClick={() => setSearch("")}>
              Clear search
            </Button>
          }
        />
      ) : (
        groups.map((group) => {
          const onCount = group.modules.filter(
            (module) => module.alwaysOn || module.enabled,
          ).length;

          return (
            <section key={group.category} className="border-t border-hairline first:border-t-0">
              <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-5">
                <h3 className="text-[0.6875rem] font-medium uppercase tracking-wide text-muted">
                  {moduleCategoryLabel(group.category)}
                </h3>
                <span className="text-[0.6875rem] tabular-nums text-muted">
                  {onCount} of {group.modules.length} on
                </span>
              </div>
              <ul className="divide-y divide-hairline">
                {group.modules.map((module) => {
                  const isOn = module.alwaysOn || module.enabled;

                  return (
                    <li
                      key={module.id}
                      className="group relative transition-colors hover:bg-raised/60"
                    >
                      <div className="flex items-start justify-between gap-4 px-5 py-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              aria-hidden
                              className={`size-1.5 shrink-0 rounded-full ${
                                isOn ? "bg-ok" : "bg-muted/40"
                              }`}
                            />
                            <Link
                              href={`/admin/clients/${tenantId}/modules/${module.id}`}
                              className="text-sm font-medium text-ink after:absolute after:inset-0 focus-visible:outline-none"
                            >
                              {module.name}
                            </Link>
                            {module.alwaysOn ? <Tag>Always on</Tag> : null}
                            {!module.defaultEnabled ? <Tag>Add-on</Tag> : null}
                          </div>
                          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">
                            {module.description}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-[0.625rem] text-muted">
                            <Tag>
                              {module.featureCount}{" "}
                              {module.featureCount === 1 ? "feature" : "features"}
                            </Tag>
                            <span>{isOn ? "On for this client" : "Off for this client"}</span>
                          </div>
                          {module.copyKey ? (
                            <div className="relative z-10 mt-2">
                              <MessageCopy
                                tenantId={tenantId}
                                copyKey={module.copyKey}
                                copy={messageCopy[module.copyKey]}
                              />
                            </div>
                          ) : null}
                        </div>
                        {module.alwaysOn ? null : (
                          <div className="relative z-10 shrink-0">
                            <ModuleToggle
                              tenantId={tenantId}
                              moduleId={module.id}
                              moduleName={module.name}
                              businessName={businessName}
                              enabled={isOn}
                              disabled={!module.platformEnabled}
                              disabledReason="Switched off for all clients in System → Modules."
                            />
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}
    </>
  );
}
