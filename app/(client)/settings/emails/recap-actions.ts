"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getClientSession } from "@/lib/auth/session";
import { setRecapEnabled } from "@/lib/db/weekly-recap";
import { AppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";
import { RECAP_COPY } from "@/lib/weekly-recap";

const NOT_SAVED = "The recap setting was not saved. Reload the page and try again.";

const recapSchema = z.object({ enabled: z.boolean() });

/** The Monday recap switch. Only the owner can change it. */
export async function saveRecapEnabledAction(input: unknown): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (session.data.role !== "client_admin") {
      throw new AppError("CRM_UNAUTHORIZED", {
        detail: { reason: "Only the owner can change the recap setting" },
      });
    }

    const parsed = recapSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { issues: parsed.error.issues } }),
          { tenantId, module: "mail" },
        ),
      };
    }

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const saved = await setRecapEnabled(supabase, tenantId, parsed.data.enabled);
    if (!saved.ok) {
      await failAction(saved.error, { tenantId, module: "mail" });
      return { error: userMessage(saved.error.code, NOT_SAVED) };
    }
    if (!saved.data) return { error: RECAP_COPY.notSaved };

    revalidatePath("/settings/emails");
    return { error: null };
  } catch (cause) {
    if (!(cause instanceof AppError)) throw cause;
    await failAction(cause, { tenantId, module: "mail" });
    return { error: userMessage(cause.code, NOT_SAVED) };
  }
}
