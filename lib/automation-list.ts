import {
  AUTOMATION_DEFAULT_VISIT_HOURS,
  timingLabel,
  triggerConditionLabel,
  triggerLabel,
  visitReminderTimingLabel,
  type AutomationStep,
  type AutomationTrigger,
} from "@/lib/automations";
import type { AutomationRunLogEntry } from "@/lib/automation-run-log";

/**
 * Pure helpers for the Automations list: the trigger in plain words, the
 * template email each automation sends, search and On/Off filters, the count
 * line and the last run outcome.
 */

export type AutomationListItem = {
  id: string;
  name: string;
  active: boolean;
  triggerType: AutomationTrigger;
  triggerStageId: string | null;
  delayMinutes: number;
  visitHoursBefore: number;
  steps: AutomationStep[];
};

export type AutomationStatusFilter = "" | "on" | "off";

export const AUTOMATION_LIST_EMPTY = {
  none: "No automations yet. Create one to send a saved template email or add a note when a trigger happens.",
  search: "No automations match that search.",
  statusOn: "No automations are on yet.",
  statusOff: "No automations are off.",
} as const;

export function automationTemplateNames(
  automation: Pick<AutomationListItem, "steps">,
  templateNames: Record<string, string>,
): string[] {
  return automation.steps.flatMap((step) => {
    if (step.action !== "send_email") return [];
    const name = templateNames[step.templateId]?.trim();
    return [name || "Deleted template"];
  });
}

export function automationTemplateLine(
  automation: Pick<AutomationListItem, "steps">,
  templateNames: Record<string, string>,
): string {
  const names = automationTemplateNames(automation, templateNames);
  return names.length > 0 ? names.join(", ") : "No template email; adds a note only.";
}

export function automationTriggerPlain(
  automation: Pick<
    AutomationListItem,
    "triggerType" | "triggerStageId" | "delayMinutes" | "visitHoursBefore"
  >,
  stageNames: Record<string, string> = {},
): string {
  if (automation.triggerType === "visit_coming_up") {
    return `${triggerLabel(automation.triggerType)} ${visitReminderTimingLabel(
      automation.visitHoursBefore ?? AUTOMATION_DEFAULT_VISIT_HOURS,
    )}`;
  }
  const trigger = triggerConditionLabel(
    automation.triggerType,
    automation.triggerStageId,
    stageNames,
  );
  return automation.delayMinutes > 0
    ? `${trigger}, ${timingLabel(automation.delayMinutes).toLowerCase()}`
    : trigger;
}

export function filterAutomations<T extends AutomationListItem>(
  automations: T[],
  filters: {
    query?: string;
    status?: string;
    templateNames: Record<string, string>;
  },
): T[] {
  const query = filters.query?.trim().toLowerCase() ?? "";
  const status: AutomationStatusFilter =
    filters.status === "on" || filters.status === "off" ? filters.status : "";
  return automations.filter((automation) => {
    if (status === "on" && !automation.active) return false;
    if (status === "off" && automation.active) return false;
    if (!query) return true;
    if (automation.name.toLowerCase().includes(query)) return true;
    return automationTemplateNames(automation, filters.templateNames).some((name) =>
      name.toLowerCase().includes(query),
    );
  });
}

export function automationEmptyLine({
  total,
  query,
  status,
}: {
  total: number;
  query?: string;
  status?: string;
}): string {
  if (total === 0) return AUTOMATION_LIST_EMPTY.none;
  if (query?.trim()) return AUTOMATION_LIST_EMPTY.search;
  if (status === "on") return AUTOMATION_LIST_EMPTY.statusOn;
  if (status === "off") return AUTOMATION_LIST_EMPTY.statusOff;
  return AUTOMATION_LIST_EMPTY.none;
}

export type AutomationLastRun = {
  at: string | null;
  tone: "neutral" | "ok" | "warn" | "danger";
  label: string;
  detail: string | null;
};

export function automationLastRun(
  entry: AutomationRunLogEntry | null | undefined,
): AutomationLastRun {
  if (!entry) {
    return { at: null, tone: "neutral", label: "Has not run yet.", detail: null };
  }
  if (entry.result === "Held") {
    return {
      at: entry.at,
      tone: "warn",
      label: "Held for quiet hours",
      detail: entry.heldNote,
    };
  }
  const skipped = entry.steps.find((step) => step.status === "skipped");
  if (skipped) {
    const reason = skipped.text.replace(/^Skipped:\s*/i, "").trim();
    return {
      at: entry.at,
      tone: "warn",
      label: reason ? `Skipped: ${reason}` : "Skipped",
      detail: entry.heldNote,
    };
  }
  if (entry.result === "Failed") {
    const failed = entry.steps.find((step) => step.status === "failed");
    const reason = (failed?.text.replace(/^Failed:\s*/i, "") || entry.reason || "").trim();
    return {
      at: entry.at,
      tone: "danger",
      label: reason ? `Failed: ${reason}` : "Failed",
      detail: entry.heldNote,
    };
  }
  const sent = entry.steps.some((step) => /^Sent the template email/i.test(step.text));
  return {
    at: entry.at,
    tone: "ok",
    label: sent ? "Sent" : "Ran",
    detail: entry.heldNote,
  };
}

/** The newest entry per automation from a newest-first run log list. */
export function latestAutomationRuns(
  entries: readonly AutomationRunLogEntry[],
): Record<string, AutomationRunLogEntry> {
  const latest: Record<string, AutomationRunLogEntry> = {};
  for (const entry of entries) {
    if (!entry.automationId || latest[entry.automationId]) continue;
    latest[entry.automationId] = entry;
  }
  return latest;
}
