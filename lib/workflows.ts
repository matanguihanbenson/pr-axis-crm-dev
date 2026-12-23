import { MODULES, type ModuleId } from "@/lib/modules";

/** How many rows the Recent runs list shows. */
export const RECENT_WORKFLOW_RUN_LIMIT = 10;

export type WorkflowCatalogEntry = {
  /** The module id the app uses for the workflow. */
  id: ModuleId;
  /** The real module name from the registry. */
  name: string;
  featureId: string;
  featureName: string;
  /** The main n8n workflow id the app triggers. */
  workflow: string;
  /** Every workflow id the module owns. */
  workflows: string[];
  /** Workflow ids whose rows belong to this card's last run. */
  runWorkflows: string[];
  /** One plain sentence, from the registry. */
  does: string;
  /** The trigger in plain words. */
  trigger: string;
};

const TRIGGER_COPY: Partial<Record<ModuleId, string>> = {
  missed_call: "When a call is not answered.",
  instant_reply: "When a new inquiry comes in.",
  nurture: "On day 1, day 3 and day 7 after a lead comes in.",
  appointment: "When a booking is made, then 24 hours and 1 hour before the visit.",
  no_show: "When a customer misses an appointment.",
  stale_lead: "When a lead has no activity for 7 days.",
  review_request: "When a job is marked done, with retries on day 1 and day 3.",
};

/**
 * The workflows the app actually runs, built from the module registry so the
 * names and sentences stay the same ones the rest of the app uses. Automations
 * has no workflow of its own; it is the in-app automation builder.
 */
export const WORKFLOWS: WorkflowCatalogEntry[] = MODULES.filter(
  (module) =>
    module.category === "automation" &&
    module.workflows.length > 0 &&
    TRIGGER_COPY[module.id] !== undefined,
).map((module) => {
  const workflowFeature =
    module.features.find((feature) => feature.kind === "workflow") ?? module.features[0];
  const primary =
    module.id === "nurture" && module.workflows.length > 1
      ? module.workflows[1]!
      : module.workflows[0]!;
  const runWorkflows = module.id === "nurture" ? [primary] : [...module.workflows];
  return {
    id: module.id,
    name: module.name,
    featureId: workflowFeature?.id ?? "",
    featureName: workflowFeature?.name ?? module.name,
    workflow: primary,
    workflows: [...module.workflows],
    runWorkflows,
    does: module.description,
    trigger: TRIGGER_COPY[module.id]!,
  };
});

export function getWorkflow(id: string): WorkflowCatalogEntry | undefined {
  return WORKFLOWS.find((workflow) => workflow.id === id);
}

export type WorkflowRunTone = "neutral" | "ok" | "warn" | "danger";

export type WorkflowRunOutcome = {
  label: string;
  count: number;
  tone: WorkflowRunTone;
};

export type WorkflowRunInput = {
  id?: string | null;
  workflow?: string | null;
  event?: string | null;
  status?: string | null;
  detail?: unknown;
  created_at?: string | null;
};

export type WorkflowCardModel = WorkflowCatalogEntry & {
  on: boolean;
  lastRun: {
    at: string | null;
    outcome: WorkflowRunOutcome;
  } | null;
};

export type RecentWorkflowRun = {
  id: string;
  at: string | null;
  workflowId: string;
  workflowName: string;
  outcome: WorkflowRunOutcome;
};

export const WORKFLOW_COPY = {
  pageTitle: "Workflows",
  pageDescription:
    "See what each workflow does, switch workflows on or off, and read the last ten runs.",
  switchHeading: "All workflows",
  switchLabel: "Turn all workflows on or off",
  switchHint:
    "One switch controls every workflow. Turning it off stops all workflows and the daily job from sending.",
  switchOnTitle: "Workflows turned on",
  switchOnMessage: "Workflows will run again when their trigger happens.",
  switchOffTitle: "Workflows turned off",
  switchOffMessage: "Nothing will send until you turn workflows back on.",
  noPlanTitle: "No workflows on this plan",
  noPlanBody: "Ask pr-axis to change your plan to use workflows.",
  mailTitle: "Mail is not set up",
  mailBody:
    "Workflows cannot send email until the sender address is added. Ask pr-axis to add it in Settings, Email.",
  mailAction: "Open Email settings",
  pausedTitle: "Workflows are off",
  pausedBody: "Nothing sends while workflows are off. Turn them on with the switch below.",
  cardsHeading: "Workflows",
  cardsHint:
    "One card for each workflow the app has. Every card follows the switch above, so they turn on and off together.",
  lastRunPrefix: "Last run: ",
  neverRun: "Has not run yet.",
  itemsLabel: "Items handled: ",
  recentHeading: "Recent runs",
  recentDescription: "The last ten workflow runs, newest first.",
  recentEmptyTitle: "No workflow has run yet.",
  recentEmptyBody:
    "The app writes a row in the workflow run log when a workflow starts. Runs will show here after that.",
  recentCountNote:
    "Each row is one run from the workflow run log. The item count comes from what the run recorded; a run with no count shows one item.",
} as const;

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function positiveCount(value: unknown): number | null {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string" && /^\d+$/.test(value.trim())
        ? Number(value.trim())
        : NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : null;
}

function detailCount(detail: Record<string, unknown>): number | null {
  for (const key of [
    "sent",
    "sentCount",
    "items",
    "itemCount",
    "handled",
    "handledCount",
    "messagesSent",
    "count",
    "total",
  ]) {
    const value = positiveCount(detail[key]);
    if (value !== null) return value;
  }
  return null;
}

/** Plain words for a raw run reason, keeping known mail setup stops short. */
export function isMailNotSetUpReason(value: unknown): boolean {
  const raw = text(value);
  if (!raw) return false;
  return (
    /mail.*not set up/i.test(raw) ||
    /has no mail sending set up/i.test(raw) ||
    /no mail sending set up/i.test(raw) ||
    /sender address.*not set up/i.test(raw) ||
    /email sending.*not set up/i.test(raw) ||
    /CRM_MAIL_NOT_CONFIGURED/i.test(raw)
  );
}

function plainReason(value: unknown): string | null {
  const raw = text(value);
  if (!raw) return null;
  const firstLine = raw.split(/\r?\n/)[0]!.trim();
  return firstLine
    .replace(/^[A-Z][A-Z0-9_]{2,}:\s*/, "")
    .replace(/^Error:\s*/i, "")
    .slice(0, 140);
}

function runReason(detail: Record<string, unknown>): string | null {
  const keys = ["error", "reason", "providerError", "message", "detail"] as const;
  for (const key of keys) {
    if (text(detail[key])) return text(detail[key]);
  }
  return null;
}

/** Turn one workflow_runs row into a plain outcome with its item count. */
export function formatWorkflowRunOutcome(run: WorkflowRunInput): WorkflowRunOutcome {
  const detail = record(run.detail);
  const status = text(run.status)?.toLowerCase() ?? "";
  const rawReason = runReason(detail);
  const count = detailCount(detail);

  if (status === "ok") {
    const total = count ?? 1;
    return { label: `Sent ${total}`, count: total, tone: "ok" };
  }

  if (isMailNotSetUpReason(rawReason)) {
    return { label: "Stopped: mail is not set up", count: count ?? 0, tone: "warn" };
  }

  if (status === "skipped") {
    return { label: "Nothing to send", count: count ?? 0, tone: "neutral" };
  }

  if (status === "failed") {
    const reason = plainReason(rawReason);
    return {
      label: reason ? `Failed: ${reason}` : "Failed",
      count: count ?? 0,
      tone: "danger",
    };
  }

  if (status === "open") {
    return { label: "Still running", count: 0, tone: "neutral" };
  }

  return { label: "No result recorded", count: 0, tone: "neutral" };
}

/** Sort newest first without changing the caller's array. */
export function sortWorkflowRunsNewestFirst<T extends WorkflowRunInput>(runs: readonly T[]): T[] {
  return [...runs].sort((left, right) => {
    const leftAt = Date.parse(left.created_at ?? "") || 0;
    const rightAt = Date.parse(right.created_at ?? "") || 0;
    return rightAt - leftAt;
  });
}

export function workflowDisplayName(workflowId: string | null | undefined): string {
  const id = text(workflowId);
  if (!id) return "Workflow";
  const exact = WORKFLOWS.find((workflow) => workflow.workflow === id);
  if (exact) return exact.name;
  const listed = WORKFLOWS.find((workflow) => workflow.runWorkflows.includes(id));
  if (listed) return listed.name;
  const owned = WORKFLOWS.find((workflow) => workflow.workflows.includes(id));
  if (owned) return owned.name;
  return id;
}

/** The newest run that belongs to one workflow card, or null. */
export function latestRunForWorkflow<T extends WorkflowRunInput>(
  workflow: WorkflowCatalogEntry,
  runs: readonly T[],
): T | null {
  const allowed = new Set(workflow.runWorkflows);
  return (
    sortWorkflowRunsNewestFirst(runs).find(
      (run) => typeof run.workflow === "string" && allowed.has(run.workflow),
    ) ?? null
  );
}

/** One card for every workflow, with its last run and shared on/off state. */
export function buildWorkflowCards(
  runs: readonly WorkflowRunInput[],
  paused: boolean,
): WorkflowCardModel[] {
  return WORKFLOWS.map((workflow) => {
    const last = latestRunForWorkflow(workflow, runs);
    return {
      ...workflow,
      on: !paused,
      lastRun: last
        ? {
            at: text(last.created_at),
            outcome: formatWorkflowRunOutcome(last),
          }
        : null,
    };
  });
}

/** The Recent runs list: newest first, at most ten, each with plain words. */
export function buildRecentWorkflowRuns(
  runs: readonly WorkflowRunInput[],
  limit = RECENT_WORKFLOW_RUN_LIMIT,
): RecentWorkflowRun[] {
  return sortWorkflowRunsNewestFirst(runs)
    .slice(0, Math.max(0, limit))
    .map((run, index) => {
      const workflowId = text(run.workflow) ?? "";
      const at = text(run.created_at);
      return {
        id: text(run.id) ?? `${workflowId || "run"}-${at ?? index}`,
        at,
        workflowId,
        workflowName: workflowDisplayName(workflowId),
        outcome: formatWorkflowRunOutcome(run),
      };
    });
}
