import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  clearScheduledSend,
  dueScheduledSends,
  writeScheduledSendError,
} from "@/lib/db/invoice-schedule";
import { sendInvoiceToCustomer } from "@/app/(client)/invoices/send";
import type { Tenant } from "@/lib/db/types";

type TenantSendRow = Pick<Tenant, "id" | "business_name" | "currency_code">;

export type ScheduledSendRun = { sent: number; failed: number; ok: boolean };

/**
 * Sends every draft whose scheduled time has come, through the same send path
 * the Send press uses. A refusal keeps the instant, so the next run tries
 * again; only a sent invoice loses its schedule.
 */
export async function runScheduledInvoiceSends(
  admin: SupabaseClient,
  options: { from: string; now?: Date },
): Promise<ScheduledSendRun> {
  const now = options.now ?? new Date();
  const due = await dueScheduledSends(admin, now.toISOString());
  if (!due.ok) return { sent: 0, failed: 0, ok: false };
  if (due.data.length === 0) return { sent: 0, failed: 0, ok: true };

  const tenantIds = [...new Set(due.data.map((row) => row.tenantId))];
  const { data: tenants, error } = await admin
    .from("tenants")
    .select("id, business_name, currency_code")
    .in("id", tenantIds);
  if (error) return { sent: 0, failed: 0, ok: false };
  const byId = new Map((tenants ?? []).map((row: TenantSendRow) => [row.id, row]));

  let sent = 0;
  let failed = 0;
  for (const row of due.data) {
    const tenant = byId.get(row.tenantId);
    if (!tenant) {
      failed += 1;
      continue;
    }
    const result = await sendInvoiceToCustomer(admin, {
      tenant,
      invoiceId: row.invoiceId,
      from: options.from,
      now,
    });
    if (result.status === "sent") {
      sent += 1;
      await clearScheduledSend(admin, row.tenantId, row.invoiceId);
      continue;
    }
    failed += 1;
    await writeScheduledSendError(admin, row.tenantId, row.invoiceId, result.message);
  }
  return { sent, failed, ok: true };
}
