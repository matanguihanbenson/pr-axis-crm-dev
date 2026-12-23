import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import {
  buildInvoiceStripSummary,
  invoiceStripWindow,
  type InvoiceStripRaw,
  type InvoiceStripSummary,
} from "@/lib/invoice-list";
import { query, type Result } from "./result";

/** One grouped read for the Invoices strip, held to one business. */
export async function getInvoicesStripSummary(
  supabase: SupabaseClient,
  tenantId: string,
  options: { today: string; timeZone: string },
): Promise<Result<InvoiceStripSummary>> {
  const window = invoiceStripWindow(options.today, options.timeZone);
  const result = await query<InvoiceStripRaw>(() =>
    supabase
      .rpc("invoices_strip_summary", {
        p_tenant: tenantId,
        p_today: window.today,
        p_month_start: window.monthStart,
        p_next_month_start: window.nextMonthStart,
      })
      .single<InvoiceStripRaw>(),
  );
  if (!result.ok) return result;
  if (!result.data || typeof result.data !== "object") {
    return { ok: false, error: new AppError("CRM_DATA_FAILED", { detail: { stage: "invoices-strip-summary" } }) };
  }
  return { ok: true, data: buildInvoiceStripSummary(result.data) };
}
