export const HEALTH_WINDOWS = ["hourly", "daily", "weekly", "monthly", "yearly"] as const;

export type HealthWindow = (typeof HEALTH_WINDOWS)[number];

export const HEALTH_WINDOW_LABEL: Record<HealthWindow, string> = {
  hourly: "Hourly",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  yearly: "Yearly",
};

/** A completed run at or over this duration is shown on the Slow line. */
export const SLOW_RUN_MS = 60_000;

export type ModuleRunBucket = {
  startsAt: string;
  label: string;
  axisLabel: string;
  successful: number;
  failed: number;
  slow: number;
};

export type RunSeries = {
  buckets: ModuleRunBucket[];
  successful: number;
  failed: number;
  slow: number;
  total: number;
};

export const EMPTY_RUN_SERIES: RunSeries = {
  buckets: [],
  successful: 0,
  failed: 0,
  slow: 0,
  total: 0,
};

export type ModuleRunSeries = RunSeries & {
  moduleId: string;
};

export type ModuleRunHealth = {
  window: HealthWindow;
  generatedAt: string;
  modules: ModuleRunSeries[];
};

/** One tenant's runs for the client Overview health card. */
export type TenantRunHealth = {
  window: HealthWindow;
  generatedAt: string;
  series: RunSeries;
};

export function isHealthWindow(value: unknown): value is HealthWindow {
  return typeof value === "string" && (HEALTH_WINDOWS as readonly string[]).includes(value);
}
