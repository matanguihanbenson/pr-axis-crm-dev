import "server-only";

import { AppError } from "@/lib/errors";
import { TENANT_INTEGRATIONS, type IntegrationId, type TenantIntegration } from "@/lib/integrations";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { query, type Result } from "./result";

export type { IntegrationId, TenantIntegration };
export { TENANT_INTEGRATIONS };

export async function listTenantIntegrations(
  tenantId: string,
): Promise<Result<TenantIntegration[]>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  const stored = await query<Array<{ provider: string; label: string }>>(
    () =>
      admin
        .from("tenant_credentials")
        .select("provider, label")
        .eq("tenant_id", tenantId)
        .in(
          "provider",
          TENANT_INTEGRATIONS.map((integration) => integration.id),
        ),
    "CRM_INTEGRATION_NOT_CONNECTED",
  );
  if (!stored.ok) return stored;

  const byProvider = new Map(stored.data.map((row) => [row.provider, row.label]));
  return {
    ok: true,
    data: TENANT_INTEGRATIONS.map((integration) => ({
      ...integration,
      connected: byProvider.has(integration.id),
      label: byProvider.get(integration.id) ?? null,
    })),
  };
}

export async function resetTenantIntegration(
  tenantId: string,
  integration: IntegrationId,
): Promise<Result<null>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  // The deleted rows come back with the delete, so no credential stored meant
  // nothing to reset; a delete that matched nothing is not an error.
  const removed = await query<Array<{ id: string }>>(
    () =>
      admin
        .from("tenant_credentials")
        .delete()
        .eq("tenant_id", tenantId)
        .eq("provider", integration)
        .select("id"),
    "CRM_INTEGRATION_NOT_CONNECTED",
  );
  if (!removed.ok) return removed;
  if (removed.data.length === 0) {
    return { ok: false, error: new AppError("CRM_INTEGRATION_NOT_CONNECTED") };
  }

  return { ok: true, data: null };
}
