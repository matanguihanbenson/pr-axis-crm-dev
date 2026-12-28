import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { OwedReminderMap } from "@/lib/owed-reminders";
import { daysLateFor, owedBand, type OwedBandKey } from "@/lib/report-owed";
import { receivedOnly } from "./payment-refunds";
import { query, type Result } from "./result";

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

type RawOwedInvoice = {
  id: string;
  due_date: string;
  total_cents: number | string;
  contact: Joined<{ email: string | null }>;
  payments: Array<{ amount_cents: number | string; refunded_at: string | null }> | null;
};

export type OwedReminderInvoice = {
  invoiceId: string;
  dueDate: string;
  daysLate: number;
  band: OwedBandKey;
};

export type OwedReminderRead = {
  map: OwedReminderMap;
  invoices: OwedReminderInvoice[];
};

/**
 * The late sent invoices of one business with the contact email and the day
 * the last reminder went out, read from what the app already records. No
 * column, function or table is added here.
 */
export async function readOwedReminderTargets(
  supabase: SupabaseClient,
  tenantId: string,
  today: string,
): Promise<Result<OwedReminderRead>> {
  const invoices = await query<RawOwedInvoice[]>(() =>
    supabase
      .from("customer_invoices")
      .select(
        "id, due_date, total_cents, contact:contacts(email), payments:customer_invoice_payments(amount_cents, refunded_at)",
      )
      .eq("tenant_id", tenantId)
      .eq("state", "sent")
      .lt("due_date", today)
      .order("due_date", { ascending: true })
      .limit(1000)
      .returns<RawOwedInvoice[]>(),
  );
  if (!invoices.ok) return invoices;

  const owed: Array<OwedReminderInvoice & { hasEmail: boolean }> = [];
  for (const row of invoices.data) {
    const paid = receivedOnly(row.payments).reduce((sum, payment) => {
      const amount = Number(payment.amount_cents);
      return Number.isFinite(amount) && amount > 0 ? sum + Math.round(amount) : sum;
    }, 0);
    const total = Math.round(Number(row.total_cents) || 0);
    if (total - paid <= 0) continue;
    const daysLate = daysLateFor(row.due_date, today);
    owed.push({
      invoiceId: row.id,
      dueDate: row.due_date,
      daysLate,
      band: owedBand(daysLate),
      hasEmail: Boolean(one(row.contact)?.email?.trim()),
    });
  }
  if (owed.length === 0) return { ok: true, data: { map: {}, invoices: [] } };

  const reminders = await query<Array<{ invoice_id: string; reminder_day: string }>>(() =>
    supabase
      .from("customer_invoice_reminders")
      .select("invoice_id, reminder_day")
      .eq("tenant_id", tenantId)
      .in(
        "invoice_id",
        owed.map((invoice) => invoice.invoiceId),
      )
      .eq("status", "sent")
      .order("reminder_day", { ascending: false })
      .returns<Array<{ invoice_id: string; reminder_day: string }>>(),
  );
  if (!reminders.ok) return reminders;

  const lastDay = new Map<string, string>();
  for (const reminder of reminders.data) {
    if (!lastDay.has(reminder.invoice_id)) lastDay.set(reminder.invoice_id, reminder.reminder_day);
  }

  const map: OwedReminderMap = {};
  const list: OwedReminderInvoice[] = [];
  for (const invoice of owed) {
    const lastReminderDay = lastDay.get(invoice.invoiceId) ?? null;
    map[invoice.invoiceId] = { invoiceId: invoice.invoiceId, lastReminderDay, hasEmail: invoice.hasEmail };
    list.push({
      invoiceId: invoice.invoiceId,
      dueDate: invoice.dueDate,
      daysLate: invoice.daysLate,
      band: invoice.band,
    });
  }
  return { ok: true, data: { map, invoices: list } };
}
