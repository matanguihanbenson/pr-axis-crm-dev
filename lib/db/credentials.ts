import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { encryptCredential, decryptCredential } from "@/lib/utils/crypto";
import { query, type Result } from "./result";

export type CredentialProvider = "plivo" | "twilio" | "resend" | "stripe" | "google";

/**
 * Replace a tenant's credential for one provider. The service-role client is
 * the only client allowed to touch tenant_credentials, so callers pass it in
 * after their own access check.
 */
export async function saveTenantCredentialValue(
  admin: SupabaseClient,
  input: {
    tenantId: string;
    provider: CredentialProvider;
    label: string;
    value: string;
  },
): Promise<Result<null>> {
  const removed = await query<null>(async () => {
    const { error } = await admin
      .from("tenant_credentials")
      .delete()
      .eq("tenant_id", input.tenantId)
      .eq("provider", input.provider);
    return { data: null, error };
  });
  if (!removed.ok) return removed;

  const inserted = await query<null>(async () => {
    const { error } = await admin.from("tenant_credentials").insert({
      tenant_id: input.tenantId,
      provider: input.provider,
      label: input.label,
      encrypted_value: encryptCredential(input.value),
    });
    return { data: null, error };
  });
  if (!inserted.ok) return inserted;
  return { ok: true, data: null };
}

export type TenantCredential = { id: string; label: string; value: string };

/**
 * Read one decrypted tenant credential. Only the service-role client may read
 * tenant_credentials, and only server code calls this. The value never leaves
 * the server and is never rendered, only the label is shown in the admin.
 */
export async function getTenantCredential(
  admin: SupabaseClient | null,
  tenantId: string,
  provider: "plivo" | "twilio" | "resend" | "stripe" | "google",
): Promise<TenantCredential | null> {
  if (!admin) return null;
  const { data } = await admin
    .from("tenant_credentials")
    .select("id, label, encrypted_value")
    .eq("tenant_id", tenantId)
    .eq("provider", provider)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!data) return null;
  return {
    id: data.id as string,
    label: data.label as string,
    value: decryptCredential(data.encrypted_value as string),
  };
}
