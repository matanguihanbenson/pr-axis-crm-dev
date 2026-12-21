import "server-only";

import { AppError } from "@/lib/errors";
import { cachedSettings, clearSettingsCache } from "@/lib/cache/settings";
import { decryptCredential, encryptCredential } from "@/lib/utils/crypto";
import { getAdminSupabase } from "@/lib/supabase/admin";

export type SystemSetting = {
  key: string;
  value: string;
  updated_at: string;
  updated_by: string | null;
};

export type SettingSource = "settings" | "environment" | "none";

/**
 * One settings store for the whole platform. Later settings add keys here, not
 * another table. Reads use the service role, so a missing key or an empty table
 * is a null, never an error.
 *
 * The rows a screen needs are read in one statement and kept for
 * SETTINGS_CACHE_TTL_MS. A save clears that cache, so the next render shows the
 * new value at once.
 */
export async function getSystemSettings(
  keys: readonly string[],
): Promise<Map<string, string | null>> {
  const wanted = [...new Set(keys)].sort();
  if (wanted.length === 0) return new Map();

  return cachedSettings(`system-settings:${wanted.join(",")}`, async () => {
    const admin = getAdminSupabase();
    if (!admin) return new Map<string, string | null>();

    const { data } = await admin
      .from("system_settings")
      .select("key, value")
      .in("key", wanted)
      .returns<Array<{ key: string; value: string }>>();

    const stored = new Map((data ?? []).map((row) => [row.key, row.value]));
    return new Map(wanted.map((key) => [key, stored.get(key) ?? null]));
  });
}

export async function getSystemSetting(key: string): Promise<string | null> {
  const values = await getSystemSettings([key]);
  return values.get(key) ?? null;
}

/**
 * The one precedence rule for every moved setting: a saved Settings value, then
 * the environment variable, then nothing. A stored value wins even when the
 * variable is set to something else, so a save applies to the next read with no
 * redeploy.
 */
export async function resolveSetting(
  key: string,
  envName: string,
): Promise<{ value: string | null; saved: string | null; source: SettingSource }> {
  const saved = (await getSystemSetting(key))?.trim() || null;
  if (saved) return { value: saved, saved, source: "settings" };

  const env = process.env[envName]?.trim() || null;
  if (env) return { value: env, saved: null, source: "environment" };

  return { value: null, saved: null, source: "none" };
}

/**
 * Several settings in one read, each following the same precedence as
 * `resolveSetting`: a saved value, then the environment, then nothing. A pair
 * such as the two Turnstile keys costs one round trip, not two.
 */
export async function resolveSettings(
  entries: ReadonlyArray<{ key: string; envName: string; secret?: boolean }>,
): Promise<Array<{ value: string | null; saved: string | null; source: SettingSource }>> {
  const values = await getSystemSettings(entries.map((entry) => entry.key));
  return entries.map((entry) => {
    const raw = values.get(entry.key)?.trim() || null;
    if (raw) {
      return {
        value: entry.secret ? decryptCredential(raw) : raw,
        saved: raw,
        source: "settings" as const,
      };
    }
    const env = process.env[entry.envName]?.trim() || null;
    if (env) return { value: env, saved: null, source: "environment" as const };
    return { value: null, saved: null, source: "none" as const };
  });
}

/**
 * A secret setting, decrypted. Used for the provider app secrets and the
 * platform OAuth tokens; the plaintext never leaves the server.
 */
export async function getSecretSystemSetting(key: string): Promise<string | null> {
  const raw = await getSystemSetting(key);
  if (!raw) return null;
  return decryptCredential(raw);
}

/**
 * Secret settings follow the same precedence as every other moved setting: a
 * saved encrypted value, then the environment variable, then nothing.
 */
export async function resolveSecretSetting(
  key: string,
  envName: string,
): Promise<{ value: string | null; saved: string | null; source: SettingSource }> {
  const saved = (await getSecretSystemSetting(key))?.trim() || null;
  if (saved) return { value: saved, saved, source: "settings" };

  const env = process.env[envName]?.trim() || null;
  if (env) return { value: env, saved: null, source: "environment" };

  return { value: null, saved: null, source: "none" };
}

/** Only ever the last four characters of a saved secret reach a screen. */
export function secretLastFour(value: string | null): string | null {
  if (!value) return null;
  return value.slice(-4);
}

/**
 * Server-owned settings such as Polar product ids. This bypasses the platform
 * admin role check and must never be called from a client action; only the
 * server-side payment provider uses it.
 */
export async function setSystemSettingInternal(key: string, value: string): Promise<void> {
  const admin = getAdminSupabase();
  if (!admin) throw new AppError("CRM_CONFIG_MISSING");
  const { error } = await admin.from("system_settings").upsert(
    {
      key,
      value,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" },
  );
  if (error) {
    throw new AppError("CRM_VALIDATION_FAILED", { detail: { reason: error.message } });
  }
  clearSettingsCache();
}

/**
 * The only write path to the table. Empty means clear, because a Settings
 * field treats an empty save as "remove the override".
 */
export async function setSystemSetting(
  key: string,
  value: string,
  adminId: string,
  options: { encrypted?: boolean } = {},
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
    clearSettingsCache();
    return null;
  }

  const { data, error } = await admin
    .from("system_settings")
    .upsert(
      {
        key,
        value: options.encrypted ? encryptCredential(trimmed) : trimmed,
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

  clearSettingsCache();
  return data;
}
