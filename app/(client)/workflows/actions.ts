"use server";

import { revalidatePath } from "next/cache";
import { getClientSession } from "@/lib/auth/session";
import { setWorkflowsPaused } from "@/lib/db/workflows";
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
