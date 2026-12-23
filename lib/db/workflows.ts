import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { WORKFLOWS } from "@/lib/workflows";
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
 * One page read: the last ten runs and the newest run for each workflow. The
 * session's tenant id is always the first filter, and workflow_runs RLS also
 * limits a client to its own rows.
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
    Promise.all(
      WORKFLOWS.map((workflow) =>
        query<WorkflowRunRow | null>(() =>
          supabase
            .from("workflow_runs")
            .select(RUN_COLUMNS)
            .eq("tenant_id", tenantId)
            .in("workflow", workflow.runWorkflows)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle<WorkflowRunRow>(),
        ),
      ),
    ),
  ]);
  if (!recent.ok) return recent;
  const latestRuns: WorkflowRunRow[] = [];
  for (const result of latest) {
    if (!result.ok) return result;
    if (result.data) latestRuns.push(result.data);
  }
  return {
    ok: true,
    data: {
      recentRuns: recent.data ?? [],
      latestRuns,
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
