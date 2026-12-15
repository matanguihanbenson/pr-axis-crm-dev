"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SearchX } from "lucide-react";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { EmptyState } from "@/components/shared/EmptyState";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { Button } from "@/components/ui/Button";
import { RunChartLegend } from "@/components/shared/RunLineChart";
import { SearchField } from "@/components/shared/SearchField";
import {
  ModuleSummaryCard,
  type ModuleCardData,
} from "@/components/admin/system/ModuleSummaryCard";
import {
  EMPTY_RUN_SERIES,
  HEALTH_WINDOWS,
  HEALTH_WINDOW_LABEL,
  type HealthWindow,
  type ModuleRunHealth,
  type ModuleRunSeries,
} from "@/lib/modules/health";
import { MODULE_CATEGORIES, type ModuleCategory } from "@/lib/modules";
import { moduleCategoryLabel } from "@/lib/modules/category-label";

const LIVE_REFRESH_MS = 15_000;
const ALL_CATEGORIES = "all";
type CategoryTab = typeof ALL_CATEGORIES | ModuleCategory;

export function ModulesExplorer({
  modules,
  initialHealth,
}: {
  modules: ModuleCardData[];
  initialHealth: ModuleRunHealth;
}) {
  const [category, setCategory] = useState<CategoryTab>(ALL_CATEGORIES);
  const [search, setSearch] = useState("");
  const [window, setWindow] = useState<HealthWindow>(initialHealth.window);
  const [health, setHealth] = useState<ModuleRunHealth>(initialHealth);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestedWindow = useRef<HealthWindow>(initialHealth.window);
  const firstRender = useRef(true);

  const load = useCallback(async (nextWindow: HealthWindow, quiet: boolean) => {
    if (!quiet) {
      setLoading(true);
      setError(null);
    }
    try {
      const response = await fetch(
        `/api/admin/module-health?window=${nextWindow}`,
        { cache: "no-store" },
      );
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          payload &&
          typeof payload === "object" &&
          "message" in payload &&
          typeof payload.message === "string"
            ? payload.message
            : "Run health could not be refreshed.";
        throw new Error(message);
      }
      if (requestedWindow.current !== nextWindow) return;
      setHealth(payload as ModuleRunHealth);
      setError(null);
    } catch (cause) {
      if (requestedWindow.current !== nextWindow) return;
      setError(
        cause instanceof Error
          ? cause.message
          : "Run health could not be refreshed.",
      );
    } finally {
      if (!quiet && requestedWindow.current === nextWindow) setLoading(false);
    }
  }, []);

  useEffect(() => {
    requestedWindow.current = window;
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    void load(window, false);
  }, [window, load]);

  useEffect(() => {
    const timer = globalThis.setInterval(() => {
      void load(window, true);
    }, LIVE_REFRESH_MS);
    return () => globalThis.clearInterval(timer);
  }, [window, load]);

  const seriesByModule = useMemo(() => {
    const map = new Map<string, ModuleRunSeries>();
    for (const series of health.modules) map.set(series.moduleId, series);
    return map;
  }, [health.modules]);

  const visibleModules = useMemo(() => {
    const query = search.trim().toLowerCase();
    return modules.filter((module) => {
      if (category !== ALL_CATEGORIES && module.category !== category) return false;
      if (!query) return true;
      return `${module.name} ${module.description}`.toLowerCase().includes(query);
    });
  }, [category, modules, search]);

  const tabLabel =
    category === ALL_CATEGORIES ? "All modules" : moduleCategoryLabel(category);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-medium text-ink">Modules</h2>
        <InfoPopover
          title="Modules"
          label="Modules"
          body="Every module in the platform, grouped by category. The chart beside each module's switches shows its successful, failed and slow runs in the selected time window. Open a module to manage its features, or switch it off here and it is off for every client."
        />
        <span className="text-xs tabular-nums text-muted">
          {modules.length} modules
        </span>
        <div className="ml-auto flex flex-col items-end gap-1">
          <span className="text-[0.6875rem] font-medium text-muted">Run window</span>
          <div
            role="group"
            aria-label="Run time window"
            className="flex flex-wrap items-center gap-0.5 rounded-control border border-hairline bg-raised p-0.5"
          >
            {HEALTH_WINDOWS.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={window === option}
                onClick={() => setWindow(option)}
                className={`rounded-control px-2.5 py-1 text-xs font-medium transition-colors ${
                  window === option
                    ? "bg-surface text-ink shadow-sm"
                    : "text-muted hover:text-ink"
                }`}
              >
                {HEALTH_WINDOW_LABEL[option]}
              </button>
            ))}
          </div>
          <span role="status" className="text-[0.6875rem] text-muted">
            {loading
              ? "Refreshing runs"
              : `Refreshes every ${LIVE_REFRESH_MS / 1000} seconds`}
          </span>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-hairline pb-2">
        <div className="min-w-0 max-md:w-full max-md:[&_.astryx-tab-strip]:w-full max-md:[&_.astryx-tab-strip]:flex-wrap max-md:[&_.astryx-tab]:min-h-11">
          <TabList
            value={category}
            onChange={(value) => setCategory(value as CategoryTab)}
            role="tablist"
            aria-label="Module categories"
            hasDivider={false}
          >
            <Tab
              value={ALL_CATEGORIES}
              label="All"
              panelId="module-category-panel"
            />
            {MODULE_CATEGORIES.map((option) => (
              <Tab
                key={option}
                value={option}
                label={moduleCategoryLabel(option)}
                panelId="module-category-panel"
              />
            ))}
          </TabList>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <SearchField
            label="Search modules"
            value={search}
            onChange={setSearch}
            placeholder="Search modules"
            className="w-52"
          />
          <span className="text-[0.6875rem] tabular-nums text-muted" aria-live="polite">
            {visibleModules.length} shown
          </span>
          <RunChartLegend slowLabel="Slow (60s+)" />
        </div>
      </div>

      {error ? (
        <p role="alert" className="mb-3 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div
        id="module-category-panel"
        role="tabpanel"
        aria-label={tabLabel}
        className="grid gap-4 md:grid-cols-2"
      >
        {visibleModules.map((module) => (
          <ModuleSummaryCard
            key={module.id}
            module={module}
            window={window}
            health={
              seriesByModule.get(module.id) ?? {
                moduleId: module.id,
                ...EMPTY_RUN_SERIES,
              }
            }
          />
        ))}
        {visibleModules.length === 0 ? (
          <div className="md:col-span-2">
            <EmptyState
              compact
              icon={SearchX}
              title="No modules match this search."
              description="Try another name or switch category."
              action={
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setSearch("");
                    setCategory(ALL_CATEGORIES);
                  }}
                >
                  Clear search and filters
                </Button>
              }
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
