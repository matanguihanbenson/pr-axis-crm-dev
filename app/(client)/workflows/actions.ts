"use server";

import { revalidatePath } from "next/cache";
import { getClientSession } from "@/lib/auth/session";
import { setWorkflowEnabled, setWorkflowsPaused } from "@/lib/db/workflows";
import { WORKFLOW_COPY, findWorkflow, workflowSwitchIsOn } from "@/lib/workflows";
import { AppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getAdminSupabase } from "@/lib/supabase/admin";

const NOT_SAVED = "Workflows were not changed. Reload the page and try again.";
const OWNER_ONLY = "Only the business owner can change workflows.";

export type WorkflowsToggleResult = {
  error: string | null;
  /** The state after the change, so the switch can fall back on failure. */
  enabled: boolean;
  paused: boolean;
};

async function savePaused(
  paused: boolean,
  fallbackEnabled: boolean,
): Promise<WorkflowsToggleResult> {
  let tenantId: string | undefined;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;

    if (session.data.role !== "client_admin") {
      throw new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "Only the business owner can change workflows" },
      });
    }

    if (typeof paused !== "boolean") {
      return { error: "Choose whether workflows are on or off.", enabled: fallbackEnabled, paused: !fallbackEnabled };
    }

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const result = await setWorkflowsPaused(admin, tenantId, paused);
    if (!result.ok) {
      await failAction(result.error, { tenantId, module: "automation" }, NOT_SAVED);
      return { error: NOT_SAVED, enabled: fallbackEnabled, paused: !fallbackEnabled };
    }

    revalidatePath("/workflows");
    revalidatePath("/automations");
    const enabled = !result.data;
    return { error: null, enabled, paused: result.data };
  } catch (cause) {
    if (!(cause instanceof AppError)) throw cause;
    await failAction(cause, { tenantId, module: "automation" });
    return {
      error: cause.code === "CRM_UNAUTHORIZED" ? OWNER_ONLY : userMessage(cause.code, NOT_SAVED),
      enabled: fallbackEnabled,
      paused: !fallbackEnabled,
    };
  }
}

/** The shared on/off switch. On means workflows_paused is false. */
export async function saveWorkflowsEnabledAction(enabled: boolean): Promise<WorkflowsToggleResult> {
  return savePaused(!enabled, !enabled);
}

/** The same switch named by the flag it writes, for direct callers. */
export async function setWorkflowsPausedAction(paused: boolean): Promise<WorkflowsToggleResult> {
  return savePaused(paused, !paused);
}

export type WorkflowSwitchActionResult = {
  error: string | null;
  /** The state after the change, or the old state when the save is refused. */
  enabled: boolean;
  workflowId: string;
};

/** One workflow's own switch. On means its key is not stored as false. */
export async function saveWorkflowEnabledAction(
  workflowId: string,
  enabled: boolean,
): Promise<WorkflowSwitchActionResult> {
  const entry = typeof workflowId === "string" ? findWorkflow(workflowId) : undefined;
  let tenantId: string | undefined;
  let fallbackEnabled = enabled === true;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;

    if (session.data.role !== "client_admin") {
      throw new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "Only the business owner can change workflows" },
      });
    }

    if (!entry || typeof enabled !== "boolean") {
      return {
        error: "Choose a workflow and whether it is on or off.",
        enabled: fallbackEnabled,
        workflowId: entry?.workflow ?? "",
      };
    }

    fallbackEnabled = workflowSwitchIsOn(
      session.data.tenant.workflow_switches,
      entry.workflow,
    );

    const admin = getAdminSupabase();
    if (!admin) throw new AppError("CRM_CONFIG_MISSING");

    const result = await setWorkflowEnabled(admin, tenantId, entry.workflow, enabled);
    if (!result.ok) {
      await failAction(
        result.error,
        { tenantId, module: "automation" },
        WORKFLOW_COPY.workflowNotSaved,
      );
      return {
        error: WORKFLOW_COPY.workflowNotSaved,
        enabled: fallbackEnabled,
        workflowId: entry.workflow,
      };
    }

    revalidatePath("/workflows");
    return {
      error: null,
      enabled: result.data.enabled,
      workflowId: result.data.workflowId,
    };
  } catch (cause) {
    if (!(cause instanceof AppError)) throw cause;
    await failAction(cause, { tenantId, module: "automation" });
    return {
      error:
        cause.code === "CRM_UNAUTHORIZED"
          ? OWNER_ONLY
          : userMessage(cause.code, WORKFLOW_COPY.workflowNotSaved),
      enabled: fallbackEnabled,
      workflowId: entry?.workflow ?? "",
    };
  }
}
