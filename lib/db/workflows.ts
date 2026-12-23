import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import {
  findWorkflow,
  parseWorkflowSwitches,
  setWorkflowSwitchValue,
  workflowSwitchIsOn,
} from "@/lib/workflows";
import { query, type Result } from "./result";

export type WorkflowRunRow = {
  id: string;
  workflow: string;
  event: string | null;
  status: string;
  detail: Record<string, unknown> | null;
  created_at: string;
};

const RUN_COLUMNS = "id, workflow, event, status, detail, created_at";

export type WorkflowOverview = {
  /** The last ten rows for the Recent runs list, newest first. */
  recentRuns: WorkflowRunRow[];
  /** The newest row for each workflow card, where one exists. */
  latestRuns: WorkflowRunRow[];
};

/**
 * Two page reads only: the recent runs list and one latest-per-workflow read
 * for every card. No query runs per card. The session's tenant id is always
 * the first filter, and workflow_runs RLS also limits a client to its own rows.
 */
export async function readWorkflowOverview(
  supabase: SupabaseClient,
  tenantId: string,
  limit = 10,
): Promise<Result<WorkflowOverview>> {
  const [recent, latest] = await Promise.all([
    query<WorkflowRunRow[]>(() =>
      supabase
        .from("workflow_runs")
        .select(RUN_COLUMNS)
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false })
        .limit(limit)
        .returns<WorkflowRunRow[]>(),
    ),
    query<WorkflowRunRow[]>(async () => {
      const { data, error } = await supabase.rpc("latest_workflow_runs", {
        p_tenant_id: tenantId,
      });
      return {
        data: Array.isArray(data) ? (data as WorkflowRunRow[]) : null,
        error,
      };
    }),
  ]);
  if (!recent.ok) return recent;
  if (!latest.ok) return latest;
  return {
    ok: true,
    data: {
      recentRuns: recent.data ?? [],
      latestRuns: latest.data ?? [],
    },
  };
}

/** Read the one pause flag the workflow triggers and automation runner check. */
export async function readWorkflowsPaused(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<boolean>> {
  const row = await query<{ workflows_paused: boolean } | null>(() =>
    supabase
      .from("tenants")
      .select("workflows_paused")
      .eq("id", tenantId)
      .maybeSingle<{ workflows_paused: boolean }>(),
  );
  if (!row.ok) return row;
  return { ok: true, data: row.data?.workflows_paused === true };
}

/**
 * Write the same tenants.workflows_paused flag that lib/n8n/triggers.ts and
 * lib/automations-runner.ts read. The caller has already proved the owner
 * session; the admin client is needed because client RLS on tenants is read
 * only. Every update is filtered by the session's tenant id.
 */
export async function setWorkflowsPaused(
  admin: SupabaseClient,
  tenantId: string,
  paused: boolean,
): Promise<Result<boolean>> {
  const saved = await query<{ workflows_paused: boolean } | null>(() =>
    admin
      .from("tenants")
      .update({ workflows_paused: paused, updated_at: new Date().toISOString() })
      .eq("id", tenantId)
      .select("workflows_paused")
      .maybeSingle<{ workflows_paused: boolean }>(),
  );
  if (!saved.ok) return saved;
  if (!saved.data) {
    return {
      ok: false,
      error: new AppError("CRM_TENANT_NOT_FOUND", {
        detail: { tenantId, stage: "workflows_pause" },
      }),
    };
  }
  return { ok: true, data: saved.data.workflows_paused === true };
}

export type WorkflowSwitchWrite = {
  workflowId: string;
  enabled: boolean;
};

/**
 * Write one per-workflow switch on the tenant row beside workflows_paused. The
 * stored key is the workflow's main registry id; other stored switches stay
 * intact. The caller has already proved the owner session, and the update is
 * filtered by the session's tenant id.
 */
export async function setWorkflowEnabled(
  admin: SupabaseClient,
  tenantId: string,
  workflowId: string,
  enabled: boolean,
): Promise<Result<WorkflowSwitchWrite>> {
  const entry = findWorkflow(workflowId);
  if (!entry) {
    return {
      ok: false,
      error: new AppError("CRM_VALIDATION_FAILED", {
        detail: { tenantId, stage: "workflow_switch", workflowId },
      }),
    };
  }

  const current = await query<{ workflow_switches: unknown } | null>(() =>
    admin
      .from("tenants")
      .select("workflow_switches")
      .eq("id", tenantId)
      .maybeSingle<{ workflow_switches: unknown }>(),
  );
  if (!current.ok) return current;
  if (!current.data) {
    return {
      ok: false,
      error: new AppError("CRM_TENANT_NOT_FOUND", {
        detail: { tenantId, stage: "workflow_switch" },
      }),
    };
  }

  const key = entry.workflow;
  const next = setWorkflowSwitchValue(current.data.workflow_switches, key, enabled);
  const saved = await query<{ workflow_switches: unknown } | null>(() =>
    admin
      .from("tenants")
      .update({ workflow_switches: next, updated_at: new Date().toISOString() })
      .eq("id", tenantId)
      .select("workflow_switches")
      .maybeSingle<{ workflow_switches: unknown }>(),
  );
  if (!saved.ok) return saved;
  if (!saved.data) {
    return {
      ok: false,
      error: new AppError("CRM_TENANT_NOT_FOUND", {
        detail: { tenantId, stage: "workflow_switch" },
      }),
    };
  }

  const stored = parseWorkflowSwitches(saved.data.workflow_switches);
  return {
    ok: true,
    data: {
      workflowId: key,
      enabled: workflowSwitchIsOn(stored, key),
    },
  };
}
