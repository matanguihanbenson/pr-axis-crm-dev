import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { logHealthEvent } from "@/lib/errors/log";
import { getModule, type ModuleId } from "@/lib/modules";
import type { N8nTriggerEvent, N8nTriggerPayload, TriggerResult } from "./types";

/** A stalled n8n instance must not hold a user action open. */
const TRIGGER_TIMEOUT_MS = 5000;

/**
 * The parent workflow a module triggers. Provisioning (spec 14.3) imports that
 * parent per tenant and writes its webhook URL into tenant_modules.config, so
 * the registry only names the workflow, never the host.
 */
export function parentWorkflow(moduleId: ModuleId): string | null {
  return getModule(moduleId)?.workflows[0] ?? null;
}

export type TriggerTarget = {
  enabled: boolean;
  config: Record<string, unknown>;
};

/**
 * A module that is off never triggers (spec 14.1). The module's own config
 * lives in the tenant_modules row; the address comes from lib/n8n/config.ts.
 */
export async function readTriggerTarget(
  admin: SupabaseClient,
  tenantId: string,
  moduleId: ModuleId,
): Promise<TriggerTarget> {
  const { data } = await admin
    .from("tenant_modules")
    .select("enabled, config")
    .eq("tenant_id", tenantId)
    .eq("module_id", moduleId)
    .maybeSingle<{ enabled: boolean; config: Record<string, unknown> | null }>();

  return {
    enabled: data?.enabled === true,
    config: data?.config ?? {},
  };
}

type OpenRunResult =
  | { ok: true; id: string }
  | { ok: false; alreadyDone: boolean; message: string; code?: string };

/**
 * SEC-303. The run exists before n8n is called, so a result can only report a
 * run this app started. A derived run id (see `lib/n8n/run-id.ts`) means a
 * retry names the same row: an open or finished run is not posted again, and a
 * failed run is reopened once by whichever retry wins the status update.
 */
async function openRun(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    workflow: string;
    event: N8nTriggerEvent;
  },
  runId: string,
): Promise<OpenRunResult> {
  const opened = await admin
    .from("workflow_runs")
    .insert({
      tenant_id: input.tenantId,
      workflow: input.workflow,
      event: input.event,
      status: "open",
      detail: {},
      run_id: runId,
    })
    .select("id")
    .single<{ id: string }>();

  if (!opened.error && opened.data) return { ok: true, id: opened.data.id };

  // A unique violation means this event already opened a run. Only a failed run
  // may be tried again, so a slow first answer never becomes a second send.
  if (opened.error?.code === "23505") {
    const existing = await admin
      .from("workflow_runs")
      .select("id, status")
      .eq("tenant_id", input.tenantId)
      .eq("run_id", runId)
      .maybeSingle<{ id: string; status: string }>();

    if (existing.data) {
      if (existing.data.status !== "failed") return { ok: false, alreadyDone: true, message: "" };
      const reclaimed = await admin
        .from("workflow_runs")
        .update({ status: "open", detail: {} })
        .eq("tenant_id", input.tenantId)
        .eq("id", existing.data.id)
        .eq("status", "failed")
        .select("id");
      if (!reclaimed.error && reclaimed.data && reclaimed.data.length > 0) {
        return { ok: true, id: existing.data.id };
      }
      return { ok: false, alreadyDone: true, message: "" };
    }
  }

  return {
    ok: false,
    alreadyDone: false,
    message: opened.error?.message ?? "no row returned",
    code: opened.error?.code,
  };
}

/**
 * POST one payload. A failure is a health event and a returned reason, never a
 * thrown error: the user-facing action has already committed its write and must
 * not fail because the engine is unreachable.
 */
export async function postTrigger(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    moduleId: ModuleId;
    workflow: string;
    event: N8nTriggerEvent;
    url: string;
    payload: N8nTriggerPayload;
    /** A stable id for one business event, so a retry reuses the same run. */
    runId?: string;
  },
): Promise<TriggerResult> {
  const runId = input.runId ?? crypto.randomUUID();
  const opened = await openRun(admin, input, runId);

  if (!opened.ok) {
    if (opened.alreadyDone) return { delivered: true, reason: null };
    const error = new AppError("CRM_WORKFLOW_FAILED", {
      detail: {
        stage: "trigger-run-open",
        event: input.event,
        workflow: input.workflow,
        thrown: opened.message,
        databaseCode: opened.code ?? null,
      },
    });
    await logHealthEvent(admin, error, {
      tenantId: input.tenantId,
      module: input.moduleId,
      workflow: input.workflow,
    });
    return { delivered: false, reason: error.message };
  }

  try {
    const response = await fetch(input.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...input.payload, runId }),
      signal: AbortSignal.timeout(TRIGGER_TIMEOUT_MS),
      cache: "no-store",
    });

    if (!response.ok) {
      throw new AppError("CRM_WORKFLOW_FAILED", {
        detail: {
          stage: "trigger",
          event: input.event,
          workflow: input.workflow,
          url: input.url,
          status: response.status,
        },
      });
    }

    return { delivered: true, reason: null };
  } catch (cause) {
    const error =
      cause instanceof AppError
        ? cause
        : new AppError("CRM_WORKFLOW_FAILED", {
            detail: {
              stage: "trigger",
              event: input.event,
              workflow: input.workflow,
              url: input.url,
              cause: cause instanceof Error ? cause.message : String(cause),
            },
          });

    await admin
      .from("workflow_runs")
      .update({ status: "failed", detail: { error: error.message } })
      .eq("tenant_id", input.tenantId)
      .eq("id", opened.id)
      .eq("status", "open");

    await logHealthEvent(admin, error, {
      tenantId: input.tenantId,
      module: input.moduleId,
      workflow: input.workflow,
    });

    return { delivered: false, reason: error.message };
  }
}
