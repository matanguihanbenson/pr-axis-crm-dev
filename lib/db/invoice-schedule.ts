import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { query, type Result } from "./result";

/** One draft invoice waiting for its send time, with the business it belongs to. */
export type DueScheduledSend = {
  invoiceId: string;
  tenantId: string;
};

/** The scheduled instant on one invoice, or null when nothing is scheduled. */
export async function readScheduledSend(
  supabase: SupabaseClient,
  tenantId: string,
  invoiceId: string,
): Promise<Result<string | null>> {
  return query<string | null>(async () => {
    const { data, error } = await supabase
      .from("customer_invoices")
      .select("scheduled_send_at")
      .eq("tenant_id", tenantId)
      .eq("id", invoiceId)
      .maybeSingle<{ scheduled_send_at: string | null }>();
    return { data: data?.scheduled_send_at ?? null, error };
  });
}

export async function writeScheduledSend(
  admin: SupabaseClient,
  tenantId: string,
  invoiceId: string,
  atIso: string,
): Promise<Result<boolean>> {
  return query<boolean>(async () => {
    const { data, error } = await admin
      .from("customer_invoices")
      .update({ scheduled_send_at: atIso, scheduled_send_error: null })
      .eq("tenant_id", tenantId)
      .eq("id", invoiceId)
      .eq("state", "draft")
      .select("id")
      .maybeSingle<{ id: string }>();
    return { data: Boolean(data), error };
  });
}

/** Cancelling clears the instant, so the scheduler never sees the row again. */
export async function clearScheduledSend(
  admin: SupabaseClient,
  tenantId: string,
  invoiceId: string,
): Promise<Result<boolean>> {
  return query<boolean>(async () => {
    const { data, error } = await admin
      .from("customer_invoices")
      .update({ scheduled_send_at: null, scheduled_send_error: null })
      .eq("tenant_id", tenantId)
      .eq("id", invoiceId)
      .select("id")
      .maybeSingle<{ id: string }>();
    return { data: Boolean(data), error };
  });
}

/** The due drafts, oldest send time first. One bounded read per run. */
export async function dueScheduledSends(
  admin: SupabaseClient,
  nowIso: string,
  limit = 25,
): Promise<Result<DueScheduledSend[]>> {
  return query<DueScheduledSend[]>(async () => {
    // One service-role read across every business on purpose: the scheduled
    // send run collects each business's own due drafts, and each row carries
    // the tenant id the send then uses. No row is returned to a person here.
    const { data, error } = await admin
      .from("customer_invoices")
      .select("id, tenant_id")
      .eq("state", "draft")
      .is("deleted_at", null)
      .not("scheduled_send_at", "is", null)
      .lte("scheduled_send_at", nowIso)
      .order("scheduled_send_at", { ascending: true })
      .limit(limit);
    const rows = (data ?? []).map((row: { id: string; tenant_id: string }) => ({
      invoiceId: row.id,
      tenantId: row.tenant_id,
    }));
    return { data: rows, error };
  });
}

/** A refused send keeps its instant, so the next run tries again, and says why. */
export async function writeScheduledSendError(
  admin: SupabaseClient,
  tenantId: string,
  invoiceId: string,
  message: string,
): Promise<Result<boolean>> {
  return query<boolean>(async () => {
    const { data, error } = await admin
      .from("customer_invoices")
      .update({ scheduled_send_error: message.slice(0, 500) })
      .eq("tenant_id", tenantId)
      .eq("id", invoiceId)
      .select("id")
      .maybeSingle<{ id: string }>();
    return { data: Boolean(data), error };
  });
}
