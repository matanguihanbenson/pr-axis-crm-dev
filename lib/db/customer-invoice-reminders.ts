import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors";
import {
  isInvoiceReminderMode,
  type InvoiceReminderMode,
} from "@/lib/invoice-reminders";
import { query, type Result } from "./result";

export type InvoiceReminderLogRow = {
  id: string;
  stage: "manual" | "auto_3_days";
  reminderDay: string;
  toEmail: string;
  sentAt: string;
  createdBy: string | null;
};

type ReminderRow = {
  id: string;
  stage: "manual" | "auto_3_days";
  reminder_day: string;
  to_email: string;
  sent_at: string | null;
  created_by: string | null;
};

export async function getCustomerInvoiceReminderMode(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<Result<InvoiceReminderMode>> {
  const result = await query<{ mode: string } | null>(() =>
    supabase
      .from("customer_invoice_reminder_settings")
      .select("mode")
      .eq("tenant_id", tenantId)
      .maybeSingle<{ mode: string }>(),
  );
  if (!result.ok) return result;
  const mode = result.data?.mode ?? "off";
  return { ok: true, data: isInvoiceReminderMode(mode) ? mode : "off" };
}

export async function listCustomerInvoiceReminders(
  supabase: SupabaseClient,
  tenantId: string,
  invoiceId: string,
): Promise<Result<InvoiceReminderLogRow[]>> {
  const result = await query<ReminderRow[]>(() =>
    supabase
      .from("customer_invoice_reminders")
      .select("id, stage, reminder_day, to_email, sent_at, created_by")
      .eq("tenant_id", tenantId)
      .eq("invoice_id", invoiceId)
      .eq("status", "sent")
      .not("sent_at", "is", null)
      .order("sent_at", { ascending: false })
      .limit(50),
  );
  if (!result.ok) return result;
  return {
    ok: true,
    data: (result.data ?? []).map((row) => ({
      id: row.id,
      stage: row.stage,
      reminderDay: row.reminder_day,
      toEmail: row.to_email,
      sentAt: row.sent_at ?? "",
      createdBy: row.created_by,
    })),
  };
}

export async function countCustomerInvoiceReminders(
  supabase: SupabaseClient,
  tenantId: string,
  invoiceId: string,
): Promise<Result<number>> {
  return query<number>(async () => {
    const { count, error } = await supabase
      .from("customer_invoice_reminders")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("invoice_id", invoiceId)
      .eq("status", "sent")
      .not("sent_at", "is", null);
    return { data: count ?? 0, error };
  });
}

export async function setCustomerInvoiceReminderMode(
  supabase: SupabaseClient,
  tenantId: string,
  mode: InvoiceReminderMode,
): Promise<Result<boolean>> {
  const saved = await query<boolean>(async () => {
    const { data, error } = await supabase.rpc("set_customer_invoice_reminder_mode", {
      p_tenant: tenantId,
      p_mode: mode,
    });
    return { data: Boolean(data), error };
  });
  if (!saved.ok) return saved;
  if (!saved.data) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  return { ok: true, data: true };
}
