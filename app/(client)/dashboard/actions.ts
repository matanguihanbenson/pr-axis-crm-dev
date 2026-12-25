"use server";

import { revalidatePath } from "next/cache";
import { getClientSession } from "@/lib/auth/session";
import { hideFirstRunChecklist } from "@/lib/db/first-run-checklist";
import { AppError, toAppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { FIRST_RUN_CHECKLIST_COPY } from "@/lib/first-run-checklist";
import { getServerSupabase } from "@/lib/supabase/server";

export type HideFirstRunChecklistResult = { ok: true } | { ok: false; error: string };

export async function hideFirstRunChecklistAction(): Promise<HideFirstRunChecklistResult> {
  let tenantId: string | undefined;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const result = await hideFirstRunChecklist(supabase);
    if (!result.ok) throw result.error;

    revalidatePath("/dashboard");
    return { ok: true };
  } catch (cause) {
    const error = toAppError(cause, "CRM_SETTINGS_SAVE_FAILED");
    const message = await failAction(
      error,
      { tenantId, module: "core_crm" },
      FIRST_RUN_CHECKLIST_COPY.hideFailed,
    );
    return { ok: false, error: message };
  }
}
