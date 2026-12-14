"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { REVIEW_SETTINGS, setReviewSettings } from "@/lib/db/reviews";
import { AppError, userMessage } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";

const NOT_SAVED = "The review settings were not saved. Reload the page and try again.";

const reviewSettingsSchema = z.object({
  mode: z.enum(["ours", "google"]),
  link: z.string().trim().max(500).nullable(),
});

/** Where a customer leaves a review: our page, or the business's Google page. */
export async function saveReviewSettingsAction(input: unknown): Promise<{ error: string | null }> {
  let tenantId: string | undefined;
  try {
    const session = await getClientSession();
    if (!session.ok) throw session.error;
    tenantId = session.data.tenant.id;
    if (!can(session.data.role, "settings.write")) {
      throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot change review settings" } });
    }

    const parsed = reviewSettingsSchema.safeParse(input);
    if (!parsed.success) {
      return {
        error: await failAction(
          new AppError("CRM_VALIDATION_FAILED", { detail: { issues: parsed.error.issues } }),
          { tenantId, module: "reviews" },
        ),
      };
    }

    const supabase = await getServerSupabase();
    if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

    const saved = await setReviewSettings(supabase, tenantId, parsed.data);
    if (!saved.ok) {
      await failAction(saved.error, { tenantId, module: "reviews" });
      return { error: userMessage(saved.error.code, NOT_SAVED) };
    }
    if (!saved.data.saved) return { error: REVIEW_SETTINGS.badLink };

    revalidatePath("/settings");
    revalidatePath("/reviews");
    return { error: null };
  } catch (cause) {
    if (!(cause instanceof AppError)) throw cause;
    await failAction(cause, { tenantId, module: "reviews" });
    return { error: userMessage(cause.code, NOT_SAVED) };
  }
}
