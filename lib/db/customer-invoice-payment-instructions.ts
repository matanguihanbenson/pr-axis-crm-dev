import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import { query, type Result } from "./result";

export async function getCustomerInvoicePaymentInstructions(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<string | null>> {
  const result = await query<{ payment_instructions: string | null } | null>(() =>
    supabase
      .from("tenants")
      .select("payment_instructions")
      .eq("id", tenantId)
      .maybeSingle<{ payment_instructions: string | null }>(),
  );
  if (!result.ok) return result;
  const value = result.data?.payment_instructions?.trim() ?? "";
  return { ok: true, data: value ? value : null };
}

export async function setCustomerInvoicePaymentInstructions(
  supabase: SupabaseClient,
  tenantId: string,
  instructions: string,
): Promise<Result<boolean>> {
  const saved = await query<boolean>(async () => {
    const { data, error } = await supabase.rpc("set_invoice_payment_instructions", {
      p_tenant: tenantId,
      p_payment_instructions: instructions.trim() || null,
    });
    return { data: Boolean(data), error };
  });
  if (!saved.ok) return saved;
  if (!saved.data) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  return { ok: true, data: true };
}
