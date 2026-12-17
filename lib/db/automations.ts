import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import {
  automationStepSchema,
  type AutomationInput,
  type AutomationStep,
  type AutomationTrigger,
} from "@/lib/automations";
import { query, type Result } from "./result";

const COLUMNS =
  "id, tenant_id, name, active, trigger_type, delay_minutes, steps, created_at, updated_at";

export type Automation = {
  id: string;
  tenantId: string;
  name: string;
  active: boolean;
  triggerType: AutomationTrigger;
  delayMinutes: number;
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
  error: string | null;
};

type AutomationRow = {
  id: string;
  tenant_id: string;
  name: string;
  active: boolean;
  trigger_type: AutomationTrigger;
  delay_minutes: number;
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
  error: string | null;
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
    delayMinutes: row.delay_minutes,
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
    error: row.error,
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
    delay_minutes: input.delayMinutes,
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
          delay_minutes: input.delayMinutes,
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

export async function listActiveAutomationsForTrigger(
  supabase: SupabaseClient,
  tenantId: string,
  triggerType: AutomationTrigger,
): Promise<Result<Automation[]>> {
  const result = await query<AutomationRow[]>(
    () =>
      supabase
        .from("automations")
        .select(COLUMNS)
        .eq("tenant_id", tenantId)
        .eq("trigger_type", triggerType)
        .eq("active", true)
        .order("created_at", { ascending: true })
        .returns<AutomationRow[]>(),
    "CRM_AUTOMATION_SAVE_FAILED",
  );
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
        })
        .select(
          "id, tenant_id, automation_id, trigger_type, source_record_id, contact_id, step_index, action, status, due_at, error",
        )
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
        .select(
          "id, tenant_id, automation_id, trigger_type, source_record_id, contact_id, step_index, action, status, due_at, error",
        )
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
): Promise<Result<null>> {
  const result = await query<null>(async () => {
    const { error: updateError } = await supabase
      .from("automation_runs")
      .update({ status, error, updated_at: new Date().toISOString() })
      .eq("tenant_id", tenantId)
      .eq("id", runId);
    return { data: null, error: updateError };
  }, "CRM_AUTOMATION_SAVE_FAILED");
  if (!result.ok) return result;
  return { ok: true, data: null };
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
        .select(
          "id, tenant_id, automation_id, trigger_type, source_record_id, contact_id, step_index, action, status, due_at, error",
        )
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

export async function listAutomationRuns(
  supabase: SupabaseClient,
  tenantId: string,
  automationId?: string,
): Promise<Result<AutomationRun[]>> {
  let request = supabase
    .from("automation_runs")
    .select(
      "id, tenant_id, automation_id, trigger_type, source_record_id, contact_id, step_index, action, status, due_at, error",
    )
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
