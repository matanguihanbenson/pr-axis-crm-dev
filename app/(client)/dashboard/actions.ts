"use server";

import { revalidatePath } from "next/cache";
import { getClientSession } from "@/lib/auth/session";
import { dismissWorkspaceSetup } from "@/lib/db/workspace-setup";
import { AppError, toAppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";

export type DismissWorkspaceSetupResult = { ok: true } | { ok: false; error: string };

export async function dismissWorkspaceSetupAction(): Promise<DismissWorkspaceSetupResult> {
  let tenantId: string | undefined;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const result = await dismissWorkspaceSetup(supabase);
    if (!result.ok) throw result.error;

    revalidatePath("/dashboard");
    return { ok: true };
  } catch (cause) {
    const error = toAppError(cause, "CRM_SETTINGS_SAVE_FAILED");
    const message = await failAction(
      error,
      { tenantId, module: "core_crm" },
      "The checklist could not be dismissed. Try again.",
    );
    return { ok: false, error: message };
  }
}
