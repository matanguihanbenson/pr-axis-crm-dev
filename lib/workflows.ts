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
  /** True when part of this workflow runs on a schedule inside n8n. */
  scheduledInN8n: boolean;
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

/** Workflows with delayed or repeating sends that n8n schedules on its own. */
const SCHEDULED_IN_N8N: ReadonlySet<ModuleId> = new Set([
  "nurture",
  "appointment",
  "no_show",
  "stale_lead",
  "review_request",
]);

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
    scheduledInN8n: SCHEDULED_IN_N8N.has(module.id),
  };
});

export function getWorkflow(id: string): WorkflowCatalogEntry | undefined {
  return WORKFLOWS.find((workflow) => workflow.id === id);
}

/** Find a card by module id, primary workflow id or owned workflow id. */
/** Find the workflow card that a custom automation trigger belongs to, if any. */
export function workflowIdForAutomationTrigger(
  triggerType: string | null | undefined,
): string | null {
  if (triggerType === "new_lead") return "instant_reply";
  if (triggerType === "booking_created" || triggerType === "visit_coming_up") {
    return "appointment";
  }
  return null;
}

export function findWorkflow(id: string): WorkflowCatalogEntry | undefined {
  const wanted = id.trim();
  if (!wanted) return undefined;
  return WORKFLOWS.find(
    (workflow) =>
      workflow.id === wanted ||
      workflow.workflow === wanted ||
      workflow.workflows.includes(wanted) ||
      workflow.runWorkflows.includes(wanted),
  );
}

export type WorkflowSwitchMap = Record<string, boolean>;

/** Keep only stored boolean workflow entries. Missing keys mean on. */
export function parseWorkflowSwitches(value: unknown): WorkflowSwitchMap {
  const source = record(value);
  const switches: WorkflowSwitchMap = {};
  for (const [key, entry] of Object.entries(source)) {
    const id = key.trim();
    if (id && typeof entry === "boolean") switches[id] = entry;
  }
  return switches;
}

function switchIds(workflowId: string | null | undefined): string[] {
  const wanted = typeof workflowId === "string" ? workflowId.trim() : "";
  if (!wanted) return [];
  const entry = findWorkflow(wanted);
  return entry ? [wanted, entry.id, entry.workflow] : [wanted];
}

/** A missing workflow key defaults to on; only an explicit false turns it off. */
export function workflowSwitchIsOn(
  switches: unknown,
  workflowId: string | null | undefined,
): boolean {
  const map = parseWorkflowSwitches(switches);
  return !switchIds(workflowId).some((id) => map[id] === false);
}

/** Store one workflow switch, keeping every other workflow entry intact. */
export function setWorkflowSwitchValue(
  switches: unknown,
  workflowId: string,
  enabled: boolean,
): WorkflowSwitchMap {
  return { ...parseWorkflowSwitches(switches), [workflowId]: enabled };
}

/**
 * The one gate for a workflow run. The shared master switch wins; then the
 * per-workflow switch applies, and a workflow missing from the stored map is on.
 */
export function workflowRunAllowed(
  tenant: { workflows_paused?: unknown; workflow_switches?: unknown },
  workflowId?: string | null,
  alias?: string | null,
): boolean {
  if (tenant.workflows_paused === true) return false;
  if (!workflowId && !alias) return true;
  const map = parseWorkflowSwitches(tenant.workflow_switches);
  const ids = new Set([...switchIds(workflowId), ...switchIds(alias)]);
  for (const id of ids) {
    if (map[id] === false) return false;
  }
  return true;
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
  /** The card's own switch, before the master switch is applied. */
  ownOn: boolean;
  /** True when the shared master switch is off. */
  masterOff: boolean;
  /** Effective state: on only when the master and this card are both on. */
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
    "This master switch controls every workflow. Turning it off stops all workflows and the daily job from sending.",
  workflowOffLine: "This workflow is off. It will not send until you turn its switch on.",
  n8nScheduleLine:
    "Scheduled sends run in n8n. This switch only stops the app from starting them; it does not stop sends that n8n runs on its own schedule.",
  masterOffLine:
    "The master switch is off. Turn all workflows on to change this switch.",
  workflowOnTitle: "Workflow turned on",
  workflowOnMessage: "It will run again when its trigger happens.",
  workflowOffTitle: "Workflow turned off",
  workflowOffMessage: "It will not send until you turn it back on.",
  n8nWorkflowOffMessage:
    "The app will not start it while it is off. Scheduled sends in n8n are not stopped yet.",
  workflowNotSaved: "The workflow was not changed. Reload the page and try again.",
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
    "One card for each workflow the app has. Use each card's switch, or turn every workflow off with the master switch above.",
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

/** One card for every workflow, with its last run and its own and master state. */
export function buildWorkflowCards(
  runs: readonly WorkflowRunInput[],
  paused: boolean,
  switches: unknown = {},
): WorkflowCardModel[] {
  const map = parseWorkflowSwitches(switches);
  const masterOff = paused === true;
  return WORKFLOWS.map((workflow) => {
    const last = latestRunForWorkflow(workflow, runs);
    const ownOn = !switchIds(workflow.workflow).some((id) => map[id] === false);
    return {
      ...workflow,
      ownOn,
      masterOff,
      on: !masterOff && ownOn,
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
