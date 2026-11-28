import "server-only";

import { AppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { query, type Result } from "./result";

export type ResetReport = {
  contacts: number;
  messages: number;
  appointments: number;
  forms: number;
  form_submissions: number;
  workflow_runs: number;
};

/** One SQL function, so the whole wipe commits or nothing does. */
export async function resetTenantData(tenantId: string): Promise<Result<ResetReport>> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, error: new AppError("CRM_CONFIG_MISSING") };

  return query<ResetReport>(
    () => admin.rpc("reset_tenant_data", { p_tenant_id: tenantId }).single<ResetReport>(),
    "CRM_VALIDATION_FAILED",
  );
}
