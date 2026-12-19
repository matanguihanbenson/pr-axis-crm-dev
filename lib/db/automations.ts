import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import {
  AUTOMATION_DEFAULT_VISIT_HOURS,
  AUTOMATION_MAX_STEPS,
  automationStepSchema,
  type AutomationInput,
  type AutomationStep,
  type AutomationTrigger,
} from "@/lib/automations";
import { query, type Result } from "./result";

const COLUMNS =
  "id, tenant_id, name, active, trigger_type, trigger_stage_id, delay_minutes, trigger_hours_before, steps, created_at, updated_at";
const RUN_COLUMNS =
  "id, tenant_id, automation_id, trigger_type, source_record_id, contact_id, step_index, action, status, due_at, original_due_at, held_until, finished_at, error, created_at, updated_at";

export type Automation = {
  id: string;
  tenantId: string;
  name: string;
  active: boolean;
  triggerType: AutomationTrigger;
  triggerStageId: string | null;
  delayMinutes: number;
  visitHoursBefore: number;
  steps: AutomationStep[];
  createdAt: string;
  updatedAt: string;
};

export type AutomationRunStatus = "pending" | "running" | "ok" | "skipped" | "failed";

export type AutomationRun = {
  id: string;
  tenantId: string;
  automationId: string;
  triggerType: AutomationTrigger;
  sourceRecordId: string;
  contactId: string;
  stepIndex: number;
  action: AutomationStep | Record<string, never>;
  status: AutomationRunStatus;
  dueAt: string;
  originalDueAt: string;
  heldUntil: string | null;
  finishedAt: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
};

type AutomationRow = {
  id: string;
  tenant_id: string;
  name: string;
  active: boolean;
  trigger_type: AutomationTrigger;
  trigger_stage_id: string | null;
  delay_minutes: number;
  trigger_hours_before: number | null;
  steps: unknown;
  created_at: string;
  updated_at: string;
};

type AutomationRunRow = {
  id: string;
  tenant_id: string;
  automation_id: string;
  trigger_type: AutomationTrigger;
  source_record_id: string;
  contact_id: string;
  step_index: number;
  action: unknown;
  status: AutomationRunStatus;
  due_at: string;
  original_due_at: string | null;
  held_until: string | null;
  finished_at: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
};

function parseSteps(raw: unknown): AutomationStep[] {
  if (!Array.isArray(raw)) return [];
  const steps: AutomationStep[] = [];
  for (const candidate of raw) {
    const parsed = automationStepSchema.safeParse(candidate);
    if (parsed.success) steps.push(parsed.data);
  }
  return steps;
}

function toRecord(row: AutomationRow): Automation {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    name: row.name,
    active: row.active,
    triggerType: row.trigger_type,
    triggerStageId: row.trigger_stage_id ?? null,
    delayMinutes: row.delay_minutes,
    visitHoursBefore: row.trigger_hours_before ?? AUTOMATION_DEFAULT_VISIT_HOURS,
    steps: parseSteps(row.steps),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toRun(row: AutomationRunRow): AutomationRun {
  const parsed = automationStepSchema.safeParse(row.action);
  return {
    id: row.id,
    tenantId: row.tenant_id,
    automationId: row.automation_id,
    triggerType: row.trigger_type,
    sourceRecordId: row.source_record_id,
    contactId: row.contact_id,
    stepIndex: row.step_index,
    action: parsed.success ? parsed.data : {},
    status: row.status,
    dueAt: row.due_at,
    originalDueAt: row.original_due_at ?? row.due_at,
    heldUntil: row.held_until,
    finishedAt: row.finished_at,
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function failed(code: "CRM_AUTOMATION_SAVE_FAILED" | "CRM_AUTOMATION_NOT_FOUND", detail?: Record<string, unknown>) {
  return new AppError(code, detail ? { detail } : undefined);
}

export async function listAutomations(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<Automation[]>> {
  const result = await query<AutomationRow[]>(
    () =>
      supabase
        .from("automations")
        .select(COLUMNS)
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false })
        .limit(200)
        .returns<AutomationRow[]>(),
    "CRM_AUTOMATION_SAVE_FAILED",
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.map(toRecord) };
}

export async function createAutomation(
  supabase: SupabaseClient,
  tenantId: string,
  input: AutomationInput,
): Promise<Result<Automation>> {
  const values = {
    tenant_id: tenantId,
    name: input.name,
    trigger_type: input.triggerType,
    trigger_stage_id: input.triggerType === "deal_stage_changed" ? (input.triggerStageId ?? null) : null,
    delay_minutes: input.delayMinutes,
    trigger_hours_before: input.visitHoursBefore ?? AUTOMATION_DEFAULT_VISIT_HOURS,
    steps: input.steps,
    updated_at: new Date().toISOString(),
  };
  const result = await query<AutomationRow | null>(
    () =>
      supabase
        .from("automations")
        .insert(values)
        .select(COLUMNS)
        .single<AutomationRow>(),
    "CRM_AUTOMATION_SAVE_FAILED",
  );
  if (!result.ok) {
    if (result.error.detail?.databaseCode === "23505") {
      return {
        ok: false,
        error: failed("CRM_AUTOMATION_SAVE_FAILED", { duplicate: true }),
      };
    }
    return result as Result<Automation>;
  }
  if (!result.data) return { ok: false, error: failed("CRM_AUTOMATION_SAVE_FAILED") };
  return { ok: true, data: toRecord(result.data) };
}

export async function updateAutomation(
  supabase: SupabaseClient,
  tenantId: string,
  id: string,
  input: AutomationInput,
): Promise<Result<Automation>> {
  const result = await query<AutomationRow | null>(
    () =>
      supabase
        .from("automations")
        .update({
          name: input.name,
          trigger_type: input.triggerType,
          trigger_stage_id: input.triggerType === "deal_stage_changed" ? (input.triggerStageId ?? null) : null,
          delay_minutes: input.delayMinutes,
          trigger_hours_before: input.visitHoursBefore ?? AUTOMATION_DEFAULT_VISIT_HOURS,
          steps: input.steps,
          updated_at: new Date().toISOString(),
        })
        .eq("tenant_id", tenantId)
        .eq("id", id)
        .select(COLUMNS)
        .maybeSingle<AutomationRow>(),
    "CRM_AUTOMATION_SAVE_FAILED",
  );
  if (!result.ok) {
    if (result.error.detail?.databaseCode === "23505") {
      return {
        ok: false,
        error: failed("CRM_AUTOMATION_SAVE_FAILED", { duplicate: true }),
      };
    }
    return result as Result<Automation>;
  }
  if (!result.data) return { ok: false, error: failed("CRM_AUTOMATION_NOT_FOUND") };
  return { ok: true, data: toRecord(result.data) };
}

export async function setAutomationActive(
  supabase: SupabaseClient,
  tenantId: string,
  id: string,
  active: boolean,
): Promise<Result<{ id: string; active: boolean }>> {
  const result = await query<{ id: string; active: boolean } | null>(
    () =>
      supabase
        .from("automations")
        .update({ active, updated_at: new Date().toISOString() })
        .eq("tenant_id", tenantId)
        .eq("id", id)
        .select("id, active")
        .maybeSingle<{ id: string; active: boolean }>(),
    "CRM_AUTOMATION_SAVE_FAILED",
  );
  if (!result.ok) return result;
  if (!result.data) return { ok: false, error: failed("CRM_AUTOMATION_NOT_FOUND") };
  return { ok: true, data: result.data };
}

export async function deleteAutomation(
  supabase: SupabaseClient,
  tenantId: string,
  id: string,
): Promise<Result<{ id: string }>> {
  const result = await query<{ id: string } | null>(
    () =>
      supabase
        .from("automations")
        .delete()
        .eq("tenant_id", tenantId)
        .eq("id", id)
        .select("id")
        .maybeSingle<{ id: string }>(),
    "CRM_AUTOMATION_SAVE_FAILED",
  );
  if (!result.ok) return result;
  if (!result.data) return { ok: false, error: failed("CRM_AUTOMATION_NOT_FOUND") };
  return { ok: true, data: result.data };
}

export type AutomationStageChoice = {
  id: string;
  name: string;
  pipelineName: string;
};

/** Every pipeline stage that belongs to this business, for the trigger stage picker. */
export async function listAutomationStageChoices(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<AutomationStageChoice[]>> {
  const pipelines = await query<Array<{ id: string; name: string }>>(
    () =>
      supabase
        .from("pipelines")
        .select("id, name")
        .eq("tenant_id", tenantId)
        .order("position", { ascending: true })
        .order("created_at", { ascending: true }),
    "CRM_AUTOMATION_SAVE_FAILED",
  );
  if (!pipelines.ok) return pipelines;
  if (pipelines.data.length === 0) return { ok: true, data: [] };

  const stages = await query<Array<{ id: string; name: string; pipeline_id: string }>>(
    () =>
      supabase
        .from("pipeline_stages")
        .select("id, name, pipeline_id")
        .eq("tenant_id", tenantId)
        .in(
          "pipeline_id",
          pipelines.data.map((pipeline) => pipeline.id),
        )
        .order("position", { ascending: true }),
    "CRM_AUTOMATION_SAVE_FAILED",
  );
  if (!stages.ok) return stages;

  const pipelineNames = new Map(pipelines.data.map((pipeline) => [pipeline.id, pipeline.name]));
  return {
    ok: true,
    data: stages.data.map((stage) => ({
      id: stage.id,
      name: stage.name,
      pipelineName: pipelineNames.get(stage.pipeline_id) ?? "Pipeline",
    })),
  };
}

export async function listActiveAutomationsForTrigger(
  supabase: SupabaseClient,
  tenantId: string,
  triggerType: AutomationTrigger,
  stageId?: string | null,
): Promise<Result<Automation[]>> {
  if (triggerType === "deal_stage_changed" && !stageId) return { ok: true, data: [] };
  const result = await query<AutomationRow[]>(() => {
    let request = supabase
      .from("automations")
      .select(COLUMNS)
      .eq("tenant_id", tenantId)
      .eq("trigger_type", triggerType)
      .eq("active", true);
    if (triggerType === "deal_stage_changed") {
      request = request.eq("trigger_stage_id", stageId ?? "");
    }
    return request
      .order("created_at", { ascending: true })
      .returns<AutomationRow[]>();
  }, "CRM_AUTOMATION_SAVE_FAILED");
  if (!result.ok) return result;
  return { ok: true, data: result.data.map(toRecord) };
}

/** Claims one step for a source record. A retry gets no row and sends nothing. */
export async function createAutomationRun(
  supabase: SupabaseClient,
  input: {
    tenantId: string;
    automationId: string;
    triggerType: AutomationTrigger;
    sourceRecordId: string;
    contactId: string;
    stepIndex: number;
    action: AutomationStep;
    dueAt: string;
    originalDueAt?: string;
    heldUntil?: string | null;
  },
): Promise<Result<AutomationRun | null>> {
  const result = await query<AutomationRunRow | null>(
    () =>
      supabase
        .from("automation_runs")
        .insert({
          tenant_id: input.tenantId,
          automation_id: input.automationId,
          trigger_type: input.triggerType,
          source_record_id: input.sourceRecordId,
          contact_id: input.contactId,
          step_index: input.stepIndex,
          action: input.action,
          status: "pending",
          due_at: input.dueAt,
          original_due_at: input.originalDueAt ?? input.dueAt,
          held_until: input.heldUntil ?? null,
        })
        .select(RUN_COLUMNS)
        .single<AutomationRunRow>(),
    "CRM_AUTOMATION_SAVE_FAILED",
  );
  if (!result.ok) {
    if (result.error.detail?.databaseCode === "23505") return { ok: true, data: null };
    return result as Result<AutomationRun | null>;
  }
  return { ok: true, data: result.data ? toRun(result.data) : null };
}

export async function claimAutomationRun(
  supabase: SupabaseClient,
  tenantId: string,
  runId: string,
): Promise<Result<AutomationRun | null>> {
  const result = await query<AutomationRunRow | null>(
    () =>
      supabase
        .from("automation_runs")
        .update({ status: "running", updated_at: new Date().toISOString() })
        .eq("tenant_id", tenantId)
        .eq("id", runId)
        .eq("status", "pending")
        .select(RUN_COLUMNS)
        .maybeSingle<AutomationRunRow>(),
    "CRM_AUTOMATION_SAVE_FAILED",
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data ? toRun(result.data) : null };
}

export async function finishAutomationRun(
  supabase: SupabaseClient,
  tenantId: string,
  runId: string,
  status: "ok" | "skipped" | "failed",
  error: string | null = null,
  finishedAt = new Date().toISOString(),
): Promise<Result<null>> {
  const result = await query<null>(async () => {
    const { error: updateError } = await supabase
      .from("automation_runs")
      .update({ status, error, finished_at: finishedAt, updated_at: new Date().toISOString() })
      .eq("tenant_id", tenantId)
      .eq("id", runId);
    return { data: null, error: updateError };
  }, "CRM_AUTOMATION_SAVE_FAILED");
  if (!result.ok) return result;
  return { ok: true, data: null };
}

/** Moves a pending run to the end of quiet hours without changing its original due time. */
export async function holdAutomationRun(
  supabase: SupabaseClient,
  tenantId: string,
  runId: string,
  dueAt: string,
  heldUntil: string,
): Promise<Result<boolean>> {
  const result = await query<{ id: string } | null>(
    () =>
      supabase
        .from("automation_runs")
        .update({ due_at: dueAt, held_until: heldUntil })
        .eq("tenant_id", tenantId)
        .eq("id", runId)
        .eq("status", "pending")
        .select("id")
        .maybeSingle<{ id: string }>(),
    "CRM_AUTOMATION_SAVE_FAILED",
  );
  if (!result.ok) return result;
  return { ok: true, data: Boolean(result.data) };
}

export async function listDueAutomationRuns(
  supabase: SupabaseClient,
  now: string,
  limit = 50,
): Promise<Result<AutomationRun[]>> {
  const result = await query<AutomationRunRow[]>(
    () =>
      supabase
        .from("automation_runs")
        .select(RUN_COLUMNS)
        .eq("status", "pending")
        .lte("due_at", now)
        .order("due_at", { ascending: true })
        .limit(limit)
        .returns<AutomationRunRow[]>(),
    "CRM_AUTOMATION_SAVE_FAILED",
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.map(toRun) };
}

export async function listPendingAutomationRunsForRecord(
  supabase: SupabaseClient,
  tenantId: string,
  triggerType: AutomationTrigger,
  sourceRecordId: string,
): Promise<Result<AutomationRun[]>> {
  const result = await query<AutomationRunRow[]>(
    () =>
      supabase
        .from("automation_runs")
        .select(RUN_COLUMNS)
        .eq("tenant_id", tenantId)
        .eq("trigger_type", triggerType)
        .eq("source_record_id", sourceRecordId)
        .eq("status", "pending")
        .order("step_index", { ascending: true })
        .order("id", { ascending: true })
        .returns<AutomationRunRow[]>(),
    "CRM_AUTOMATION_SAVE_FAILED",
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.map(toRun) };
}

export async function reschedulePendingAutomationRun(
  supabase: SupabaseClient,
  tenantId: string,
  runId: string,
  input: {
    dueAt: string;
    originalDueAt: string;
    heldUntil: string | null;
    contactId?: string;
  },
): Promise<Result<boolean>> {
  const result = await query<{ id: string } | null>(
    () =>
      supabase
        .from("automation_runs")
        .update({
          due_at: input.dueAt,
          original_due_at: input.originalDueAt,
          held_until: input.heldUntil,
          ...(input.contactId ? { contact_id: input.contactId } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq("tenant_id", tenantId)
        .eq("id", runId)
        .eq("status", "pending")
        .select("id")
        .maybeSingle<{ id: string }>(),
    "CRM_AUTOMATION_SAVE_FAILED",
  );
  if (!result.ok) return result;
  return { ok: true, data: Boolean(result.data) };
}

export async function skipPendingAutomationRun(
  supabase: SupabaseClient,
  tenantId: string,
  runId: string,
  error: string,
  finishedAt: string,
): Promise<Result<boolean>> {
  const result = await query<{ id: string } | null>(
    () =>
      supabase
        .from("automation_runs")
        .update({
          status: "skipped",
          error,
          finished_at: finishedAt,
          updated_at: new Date().toISOString(),
        })
        .eq("tenant_id", tenantId)
        .eq("id", runId)
        .eq("status", "pending")
        .select("id")
        .maybeSingle<{ id: string }>(),
    "CRM_AUTOMATION_SAVE_FAILED",
  );
  if (!result.ok) return result;
  return { ok: true, data: Boolean(result.data) };
}

export async function listAutomationRuns(
  supabase: SupabaseClient,
  tenantId: string,
  automationId?: string,
): Promise<Result<AutomationRun[]>> {
  let request = supabase
    .from("automation_runs")
    .select(RUN_COLUMNS)
    .eq("tenant_id", tenantId);
  if (automationId) request = request.eq("automation_id", automationId);
  const result = await query<AutomationRunRow[]>(
    () =>
      request
        .order("created_at", { ascending: false })
        .limit(200)
        .returns<AutomationRunRow[]>(),
    "CRM_AUTOMATION_SAVE_FAILED",
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.map(toRun) };
}

/** Reads recent finished and quiet-hours-held rows for the run log, newest first. */
export async function listAutomationRunLogRows(
  supabase: SupabaseClient,
  tenantId: string,
  limit: number,
  automationId?: string,
): Promise<Result<AutomationRun[]>> {
  const wanted = Math.max(1, Math.trunc(limit));
  const maxRows = (wanted + 1) * AUTOMATION_MAX_STEPS;
  const rows: AutomationRun[] = [];
  const groups = new Set<string>();
  const chunk = 500;
  let from = 0;
  while (rows.length < maxRows) {
    const to = Math.min(from + chunk, maxRows) - 1;
    const result = await query<AutomationRunRow[]>(
      () => {
        let request = supabase
          .from("automation_runs")
          .select(RUN_COLUMNS)
          .eq("tenant_id", tenantId);
        if (automationId) request = request.eq("automation_id", automationId);
        return request
          .or("status.in.(ok,skipped,failed),held_until.not.is.null")
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to)
          .returns<AutomationRunRow[]>();
      },
      "CRM_AUTOMATION_SAVE_FAILED",
    );
    if (!result.ok) return result;
    const pageRows = result.data.map(toRun);
    rows.push(...pageRows);
    for (const row of pageRows) {
      groups.add(`${row.automationId}:${row.sourceRecordId}:${row.triggerType}`);
    }
    if (groups.size > wanted || pageRows.length < to - from + 1) break;
    from += pageRows.length;
  }
  return { ok: true, data: rows };
}
