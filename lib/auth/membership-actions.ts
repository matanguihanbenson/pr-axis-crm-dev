"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AppError, toAppError, userMessage } from "@/lib/errors";
import { logActionFailure } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";

/**
 * The target is checked by set_active_tenant against the caller's own
 * memberships, so a guessed id cannot switch the session to another business.
 * The call also writes profiles.active_tenant_id, which repairs a stored id
 * that still names a suspended business; nothing writes it during render.
 */
export async function switchTenantAction(rawTenantId: string): Promise<{ error: string | null }> {
  const parsed = z.string().uuid().safeParse(rawTenantId);
  if (!parsed.success) {
    return { error: "The business was not switched. Choose it from the switcher again." };
  }

  const supabase = await getServerSupabase();
  if (!supabase) {
    const error = new AppError("CRM_CONFIG_MISSING");
    await logActionFailure(error, { module: "auth" });
    return {
      error: userMessage(
        error.code,
        "The business was not switched. Reload the page and choose it again. If it keeps failing, contact pr-axis.",
      ),
    };
  }

  try {
    const { error } = await supabase.rpc("set_active_tenant", { p_tenant_id: parsed.data });
    if (error) {
      const switchError = new AppError("CRM_BUSINESS_SWITCH_FAILED", {
        detail: {
          thrown: error.message,
          ...(error.code ? { databaseCode: error.code } : {}),
          ...(error.details ? { databaseDetails: error.details } : {}),
          ...(error.hint ? { databaseHint: error.hint } : {}),
        },
      });
      await logActionFailure(switchError, { module: "auth" });
      return { error: userMessage(switchError.code) };
    }
  } catch (cause) {
    const error = toAppError(cause, "CRM_BUSINESS_SWITCH_FAILED");
    await logActionFailure(error, { module: "auth" });
    return { error: userMessage(error.code) };
  }

  revalidatePath("/", "layout");
  return { error: null };
}
