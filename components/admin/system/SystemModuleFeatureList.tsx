"use client";

import { useMemo, useState } from "react";
import { SearchX } from "lucide-react";
import { PlatformControls } from "@/components/admin/system/PlatformControls";
import { EmptyState } from "@/components/shared/EmptyState";
import { SearchField } from "@/components/shared/SearchField";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

export type SystemFeatureItem = {
  id: string;
  name: string;
  description: string;
  alwaysOn: boolean;
  platformEnabled: boolean;
  defaultEnabled: boolean;
  tenantCount: number;
};

export function SystemModuleFeatureList({
  moduleId,
  moduleName,
  features,
}: {
  moduleId: string;
  moduleName: string;
  features: SystemFeatureItem[];
}) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const visible = useMemo(
    () =>
      query
        ? features.filter((feature) =>
            `${feature.name} ${feature.description}`.toLowerCase().includes(query),
          )
        : features,
    [features, query],
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 border-b border-hairline px-5 py-3">
        <SearchField
          label="Search features"
          value={search}
          onChange={setSearch}
          placeholder="Search features"
          className="min-w-56 flex-1"
        />
        <span className="text-[0.6875rem] tabular-nums text-muted" aria-live="polite">
          {visible.length} of {features.length} features
        </span>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          compact
          icon={SearchX}
          title="No features match this search."
          description="Try a feature name or what it does."
          action={
            <Button size="sm" variant="secondary" onClick={() => setSearch("")}>
              Clear search
            </Button>
          }
        />
      ) : (
        <ul className="divide-y divide-hairline">
          {visible.map((feature) => (
            <li
              key={feature.id}
              className="flex flex-wrap items-start justify-between gap-4 px-5 py-4 transition-colors hover:bg-raised/40"
            >
              <div className="min-w-0 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-medium text-ink">{feature.name}</h3>
                  {feature.alwaysOn ? <Badge tone="warn">Always on</Badge> : null}
                  {!feature.platformEnabled ? (
                    <Badge tone="danger">Off for all clients</Badge>
                  ) : null}
                </div>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  {feature.description}
                </p>
                <p className="mt-1.5 text-[0.6875rem] tabular-nums text-muted">
                  {feature.tenantCount} tenants have it on
                </p>
              </div>
              {feature.alwaysOn ? null : (
                <PlatformControls
                  moduleId={moduleId}
                  moduleName={moduleName}
                  featureId={feature.id}
                  featureName={feature.name}
                  platformEnabled={feature.platformEnabled}
                  defaultEnabled={feature.defaultEnabled}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
