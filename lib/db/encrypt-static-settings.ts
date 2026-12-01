import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { N8N_WRITEBACK_KEY } from "@/lib/n8n/config";
import { PLATFORM_RESEND_KEY } from "@/lib/email/resend";
import { decryptCredential, encryptCredential } from "@/lib/utils/crypto";

/** The platform-wide keys that are not tied to one tenant, and so live here. */
export const STATIC_SECRET_KEYS = [PLATFORM_RESEND_KEY, N8N_WRITEBACK_KEY] as const;

export type StaticSecretOutcome = "encrypted" | "already_encrypted" | "missing";

export type StaticSecretMigration = {
  key: (typeof STATIC_SECRET_KEYS)[number];
  outcome: StaticSecretOutcome;
};

function isEncrypted(value: string): boolean {
  try {
    decryptCredential(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * One-time and re-runnable backfill for values saved before the writers
 * encrypted these keys. A value that already decrypts is left alone, so it is
 * safe to run after every deploy.
 */
export async function encryptStaticSettings(
  admin: SupabaseClient,
): Promise<StaticSecretMigration[]> {
  const { data, error } = await admin
    .from("system_settings")
    .select("key, value")
    .in("key", [...STATIC_SECRET_KEYS]);
  if (error) throw error;

  const rows = new Map((data ?? []).map((row) => [row.key as string, row.value as string]));
  const results: StaticSecretMigration[] = [];

  for (const key of STATIC_SECRET_KEYS) {
    const value = rows.get(key);
    if (value === undefined) {
      results.push({ key, outcome: "missing" });
      continue;
    }
    if (isEncrypted(value)) {
      results.push({ key, outcome: "already_encrypted" });
      continue;
    }

    const { error: updateError } = await admin
      .from("system_settings")
      .update({ value: encryptCredential(value), updated_at: new Date().toISOString() })
      .eq("key", key);
    if (updateError) throw updateError;

    results.push({ key, outcome: "encrypted" });
  }

  return results;
}
