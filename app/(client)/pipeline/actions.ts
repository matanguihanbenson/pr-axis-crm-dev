"use server";

import { revalidatePath } from "next/cache";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { moveContactToStage } from "@/lib/db/pipeline";
import { AppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";

const STAGE_NOT_CHANGED =
  "The stage was not changed. Reload the board and try again. If it keeps happening, contact pr-axis.";

const STAGE_UPDATE_FAILED =
  "The stage was not changed because the update did not go through. Reload the board and try again. If it keeps happening, contact pr-axis.";

/**
 * A dropped card is already out of place in the board, so the toast has to say
 * the save did not land. Every failure is logged and returned as copy, never
 * thrown, so no code or admin message can reach the client.
 */
export async function moveContactStageAction(
  contactId: string,
  stage: string,
): Promise<{ error: string | null }> {
  const session = await getClientSession();
  if (!session.ok) {
    return {
      error: await failAction(session.error, { module: "pipeline" }, STAGE_NOT_CHANGED),
    };
  }

  const tenantId = session.data.tenant.id;

  if (!can(session.data.role, "contacts.write")) {
    return {
      error: await failAction(
        new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot change stages" } }),
        { tenantId, module: "pipeline" },
      ),
    };
  }

  if (!contactId || !stage) {
    return {
      error: await failAction(
        new AppError("CRM_VALIDATION_FAILED", { detail: { fields: ["contactId", "stage"] } }),
        { tenantId, module: "pipeline" },
      ),
    };
  }

  const supabase = await getServerSupabase();
  if (!supabase) {
    return {
      error: await failAction(
        new AppError("CRM_CONFIG_MISSING"),
        { tenantId, module: "pipeline" },
        STAGE_NOT_CHANGED,
      ),
    };
  }

  const result = await moveContactToStage(supabase, tenantId, contactId, stage);
  if (!result.ok) {
    const logged = await failAction(
      result.error,
      { tenantId, module: "pipeline" },
      STAGE_NOT_CHANGED,
    );
    // A stage update reaches CRM_WORKFLOW_FAILED for any database refusal. Its
    // catalog copy says an automation did not run, which is the wrong sentence
    // for a dropped card, so this action supplies its own.
    return { error: result.error.code === "CRM_WORKFLOW_FAILED" ? STAGE_UPDATE_FAILED : logged };
  }

  revalidatePath("/pipeline");
  revalidatePath("/contacts");
  revalidatePath("/dashboard");
  return { error: null };
}
