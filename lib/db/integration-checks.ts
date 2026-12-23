import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { isFileStorageConfigured } from "@/lib/file-storage";
import {
  connectionRows,
  type ConnectionFacts,
  type ConnectionRow,
} from "@/lib/integration-checks";
import { polarConfigured } from "@/lib/payments/polar";
import { platformChannelAvailability } from "@/lib/providers/platform";

/**
 * Reads each connection once and keeps only a yes or no per row. The values
 * never leave this function; the page gets booleans, never a key.
 */
export function connectionFacts(
  channels: { email: boolean; sms: boolean; whatsapp: boolean },
  env: Record<string, string | undefined> = process.env,
): ConnectionFacts {
  return {
    email: channels.email,
    "inbound-mail": Boolean(env.RESEND_WEBHOOK_SECRET?.trim()),
    whatsapp: channels.whatsapp,
    telephony: channels.sms,
    "file-storage": isFileStorageConfigured(env),
    payments: polarConfigured(env),
  };
}

export type IntegrationCheck = {
  ok: boolean;
  message: string | null;
  checkedAt: string;
};

export async function readIntegrationChecks(
  admin: SupabaseClient | null,
  tenantId: string,
): Promise<Map<string, IntegrationCheck>> {
  const checks = new Map<string, IntegrationCheck>();
  if (!admin) return checks;
  const { data } = await admin
    .from("integration_checks")
    .select("connection, ok, message, checked_at")
    .eq("tenant_id", tenantId);
  for (const row of data ?? []) {
    checks.set(row.connection as string, {
      ok: row.ok as boolean,
      message: (row.message as string | null) ?? null,
      checkedAt: row.checked_at as string,
    });
  }
  return checks;
}

export async function saveIntegrationCheck(
  admin: SupabaseClient,
  tenantId: string,
  connection: string,
  result: { ok: boolean; message: string | null },
): Promise<void> {
  const { error } = await admin.from("integration_checks").upsert(
    {
      tenant_id: tenantId,
      connection,
      ok: result.ok,
      message: result.message,
      checked_at: new Date().toISOString(),
    },
    { onConflict: "tenant_id,connection" },
  );
  if (error) throw new Error(`integration check not stored: ${error.message}`);
}

export async function readConnections(): Promise<ConnectionRow[]> {
  const channels = await platformChannelAvailability();
  return connectionRows(connectionFacts(channels));
}
