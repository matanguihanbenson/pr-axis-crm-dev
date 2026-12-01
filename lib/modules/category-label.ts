import type { ModuleCategory } from "@/lib/modules";

const LABELS: Partial<Record<ModuleCategory, string>> = {
  core: "Core",
  automation: "Automations",
  communication: "Communication",
  reporting: "Reporting",
};

export function moduleCategoryLabel(category: ModuleCategory): string {
  return (
    LABELS[category] ??
    category.charAt(0).toUpperCase() + category.slice(1).replaceAll("_", " ")
  );
}
