import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { sendInvoiceToCustomer } from "@/app/(client)/invoices/send";
import { AUTOMATIC_ACTOR, recordActivity } from "@/lib/db/activity";
import type { MailProvider } from "@/lib/mail/providers/types";

export type RunDueInvoiceRepeatsInput = {
  from: string;
  /** The business day to run for, YYYY-MM-DD. Left out, each business uses its own day. */
  today?: string;
  now?: Date;
  provider?: MailProvider;
  limit?: number;
};

export type RunDueInvoiceRepeatsResult =
  | { ok: true; made: number; sent: number; skipped: number; failed: number }
  | { ok: false; error: string };

type RunTenant = { id: string; business_name: string; currency_code: string | null };

type PendingRunRow = {
  id: string;
  tenant_id: string;
  invoice_id: string | null;
  repeat:
    | { mode: string | null; tenant: RunTenant | RunTenant[] | null }
    | Array<{ mode: string | null; tenant: RunTenant | RunTenant[] | null }>
    | null;
  invoice: { number: string | null } | Array<{ number: string | null }> | null;
};

function one<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

/**
 * The daily repeat run the cron calls. The database job makes one draft per due
 * period (it holds the copy rules and the per-period guard), then this sends
 * each copy whose repeat says "send" through the existing invoice send path.
 * A run row is claimed before the send, so a retry never sends one copy twice,
 * and a failed send releases the claim so the next run can try again.
 */
export async function runDueInvoiceRepeats(
  admin: SupabaseClient,
  input: RunDueInvoiceRepeatsInput,
): Promise<RunDueInvoiceRepeatsResult> {
  const now = input.now ?? new Date();
  const made = await admin.rpc(
    "generate_due_customer_invoice_repeats",
    input.today ? { p_today: input.today } : {},
  );
  if (made.error) return { ok: false, error: made.error.message };
  const created = typeof made.data === "number" ? made.data : 0;

  const pending = await admin
    .from("customer_invoice_repeat_runs")
    .select(
      "id, tenant_id, invoice_id, repeat:customer_invoice_repeats!inner(mode, tenant:tenants(id, business_name, currency_code)), invoice:customer_invoices(number)",
    )
    .eq("repeat.mode", "send")
    .is("delivered_at", null)
    .not("invoice_id", "is", null)
    .order("created_at", { ascending: true })
    .limit(input.limit ?? 50);
  if (pending.error) return { ok: false, error: pending.error.message };

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const row of (pending.data ?? []) as PendingRunRow[]) {
    const repeat = one(row.repeat);
    if (!repeat || repeat.mode !== "send") continue;
    const invoiceId = row.invoice_id;
    const tenant = one(repeat.tenant);
    if (!invoiceId || !tenant) {
      skipped += 1;
      continue;
    }

    const claimed = await admin
      .from("customer_invoice_repeat_runs")
      .update({ delivered_at: now.toISOString(), delivery_error: null })
      .eq("id", row.id)
      .eq("tenant_id", row.tenant_id)
      .is("delivered_at", null)
      .select("id")
      .maybeSingle<{ id: string }>();
    if (claimed.error) {
      failed += 1;
      continue;
    }
    if (!claimed.data) {
      skipped += 1;
      continue;
    }

    const delivered = await sendInvoiceToCustomer(admin, {
      tenant: {
        id: tenant.id,
        business_name: tenant.business_name,
        currency_code: tenant.currency_code,
      },
      invoiceId,
      from: input.from,
      now,
      ...(input.provider ? { provider: input.provider } : {}),
    });

    if (delivered.status !== "sent") {
      failed += 1;
      await admin
        .from("customer_invoice_repeat_runs")
        .update({ delivered_at: null, delivery_error: delivered.message })
        .eq("id", row.id)
        .eq("tenant_id", row.tenant_id);
      continue;
    }

    await recordActivity({
      tenantId: row.tenant_id,
      actor: AUTOMATIC_ACTOR,
      action: "invoice.sent",
      targetType: "invoice",
      targetLabel: one(row.invoice)?.number ?? "Unknown invoice",
      targetId: invoiceId,
    });
    sent += 1;
  }

  return { ok: true, made: created, sent, skipped, failed };
}
