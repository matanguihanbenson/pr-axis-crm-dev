import "server-only";

import { AppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";

export type SystemSetting = {
  key: string;
  value: string;
  updated_at: string;
  updated_by: string | null;
};

/**
 * One settings store for the whole platform. Later settings add keys here, not
 * another table. Reads use the service role, so a missing key or an empty table
 * is a null, never an error.
 */
export async function getSystemSetting(key: string): Promise<string | null> {
  const admin = getAdminSupabase();
  if (!admin) return null;

  const { data } = await admin
    .from("system_settings")
    .select("value")
    .eq("key", key)
    .maybeSingle<{ value: string }>();

  return data?.value ?? null;
}

/**
 * The only write path to the table. Empty means clear, because the Settings
 * field treats an empty save as "remove the override".
 */
export async function setSystemSetting(
  key: string,
  value: string,
  adminId: string,
): Promise<SystemSetting | null> {
  const admin = getAdminSupabase();
  if (!admin) throw new AppError("CRM_CONFIG_MISSING");

  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("role")
    .eq("id", adminId)
    .maybeSingle<{ role: string }>();

  if (profileError) {
    throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: profileError.message } });
  }
  if (profile?.role !== "praxis_admin") {
    throw new AppError("CRM_UNAUTHORIZED", {
      detail: { reason: "Role cannot change platform settings", role: profile?.role ?? null },
    });
  }

  const trimmed = value.trim();

  if (!trimmed) {
    const { error } = await admin.from("system_settings").delete().eq("key", key);
    if (error) {
      throw new AppError("CRM_VALIDATION_FAILED", { detail: { reason: error.message } });
    }
    return null;
  }

  const { data, error } = await admin
    .from("system_settings")
    .upsert(
      {
        key,
        value: trimmed,
        updated_at: new Date().toISOString(),
        updated_by: adminId,
      },
      { onConflict: "key" },
    )
    .select("*")
    .single<SystemSetting>();

  if (error) {
    throw new AppError("CRM_VALIDATION_FAILED", { detail: { reason: error.message } });
  }

  return data;
}
