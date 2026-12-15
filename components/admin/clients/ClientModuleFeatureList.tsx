"use client";

import { useMemo, useState } from "react";
import { SearchX } from "lucide-react";
import { FeatureToggle } from "@/components/admin/clients/FeatureToggle";
import { EmptyState } from "@/components/shared/EmptyState";
import { SearchField } from "@/components/shared/SearchField";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";

export type ClientFeatureItem = {
  id: string;
  name: string;
  description: string;
  alwaysOn: boolean;
  enabled: boolean;
  disabledReason?: string;
};

export function ClientModuleFeatureList({
  tenantId,
  moduleId,
  moduleName,
  businessName,
  features,
}: {
  tenantId: string;
  moduleId: string;
  moduleName: string;
  businessName: string;
  features: ClientFeatureItem[];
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
                </div>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  {feature.description}
                </p>
              </div>
              {feature.alwaysOn ? null : (
                <FeatureToggle
                  tenantId={tenantId}
                  moduleId={moduleId}
                  featureId={feature.id}
                  featureName={feature.name}
                  businessName={businessName}
                  enabled={feature.enabled}
                  disabled={Boolean(feature.disabledReason)}
                  disabledReason={feature.disabledReason}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
