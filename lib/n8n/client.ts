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
  },
): Promise<TriggerResult> {
  try {
    const response = await fetch(input.url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input.payload),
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

    await logHealthEvent(admin, error, {
      tenantId: input.tenantId,
      module: input.moduleId,
      workflow: input.workflow,
    });

    return { delivered: false, reason: error.message };
  }
}
