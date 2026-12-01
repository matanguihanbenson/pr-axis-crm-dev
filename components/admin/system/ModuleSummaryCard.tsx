import Link from "next/link";
import { RunLineChart } from "@/components/shared/RunLineChart";
import { PlatformControls } from "@/components/admin/system/PlatformControls";
import { Badge } from "@/components/ui/Badge";
import type { ModuleCategory } from "@/lib/modules";
import type { HealthWindow, ModuleRunSeries } from "@/lib/modules/health";

export type ModuleCardData = {
  id: string;
  name: string;
  description: string;
  category: ModuleCategory;
  alwaysOn: boolean;
  platformEnabled: boolean;
  defaultEnabled: boolean;
  featureCount: number;
  activeFeatures: number;
  inactiveFeatures: number;
  tenantCount: number;
};

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}

export function ModuleSummaryCard({
  module,
  health,
  window,
}: {
  module: ModuleCardData;
  health: ModuleRunSeries;
  window: HealthWindow;
}) {
  return (
    <article className="relative flex h-full flex-col rounded-card border border-hairline bg-surface p-5 transition-colors hover:border-muted/40 focus-within:border-accent">
      <header className="flex flex-wrap items-start gap-2">
        <h3 className="text-base font-semibold text-ink">
          <Link
            href={`/admin/system/modules/${module.id}`}
            className="after:absolute after:inset-0 after:rounded-card focus-visible:outline-none"
          >
            {module.name}
          </Link>
        </h3>
        {module.alwaysOn ? <Badge tone="warn">Always on</Badge> : null}
        {!module.platformEnabled ? (
          <Badge tone="danger">Off for all clients</Badge>
        ) : null}
      </header>

      <p className="mt-2 text-sm leading-relaxed text-muted">{module.description}</p>

      <dl className="mt-4 grid grid-cols-2 gap-3 rounded-control bg-raised px-3 py-2.5 sm:grid-cols-4">
        <Metric label="Features" value={module.featureCount} />
        <Metric label="Active" value={module.activeFeatures} />
        <Metric label="Inactive" value={module.inactiveFeatures} />
        <Metric label="Tenants" value={module.tenantCount} />
      </dl>

      <footer className="mt-auto flex flex-col gap-3 border-t border-hairline pt-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 flex-1">
          <RunLineChart series={health} window={window} />
        </div>
        <div className="relative z-10 shrink-0 self-end">
          <PlatformControls
            moduleId={module.id}
            moduleName={module.name}
            platformEnabled={module.platformEnabled}
            defaultEnabled={module.defaultEnabled}
            alwaysOn={module.alwaysOn}
          />
        </div>
      </footer>
    </article>
  );
}
