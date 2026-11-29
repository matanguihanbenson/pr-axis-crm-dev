"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AppError, databaseErrorDetail, toAppError } from "@/lib/errors";
import { failAction } from "@/lib/errors/log";
import { getServerSupabase } from "@/lib/supabase/server";

/**
 * A failed switch leaves the login in the business it was already in, so the
 * health event belongs to that business rather than to the one it refused.
 */
async function switchFailure(supabase: SupabaseClient, error: AppError): Promise<string> {
  const { data } = await supabase
    .from("profiles")
    .select("active_tenant_id")
    .maybeSingle<{ active_tenant_id: string | null }>();
  return failAction(error, { tenantId: data?.active_tenant_id ?? null, module: "auth" });
}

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
    return {
      error: await failAction(
        new AppError("CRM_CONFIG_MISSING"),
        { module: "auth" },
        "The business was not switched. Reload the page and choose it again. If it keeps failing, contact pr-axis.",
      ),
    };
  }

  try {
    const { error } = await supabase.rpc("set_active_tenant", { p_tenant_id: parsed.data });
    if (error) {
      throw new AppError("CRM_BUSINESS_SWITCH_FAILED", { detail: databaseErrorDetail(error) });
    }
  } catch (cause) {
    const error = toAppError(cause, "CRM_BUSINESS_SWITCH_FAILED");
    return { error: await switchFailure(supabase, error) };
  }

  revalidatePath("/", "layout");
  return { error: null };
}
