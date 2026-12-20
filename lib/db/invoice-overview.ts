import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { buildInvoiceHistory, type InvoiceHistoryEntry } from "@/lib/invoice-history";
import type { CustomerInvoiceDetail, CustomerInvoicePayment } from "./customer-invoices";
import {
  countCustomerInvoiceReminders,
  type InvoiceReminderLogRow,
} from "./customer-invoice-reminders";
import { profileNames } from "./profile-names";
import { query, type Result } from "./result";

export type InvoicePaymentWithRecorder = CustomerInvoicePayment & {
  recordedByName: string | null;
};

export type InvoiceReminderSummary = {
  sentCount: number;
  lastSentAt: string | null;
};

export type InvoiceOverview = {
  payments: InvoicePaymentWithRecorder[];
  reminderSummary: InvoiceReminderSummary;
  activity: InvoiceHistoryEntry[];
};

export type InvoiceOverviewInvoice = Pick<
  CustomerInvoiceDetail,
  | "id"
  | "number"
  | "state"
  | "currency"
  | "totalCents"
  | "paidByPayments"
  | "sentAt"
  | "paidAt"
  | "voidedAt"
  | "createdAt"
  | "payments"
>;

type InvoiceActivityRow = {
  id: string;
  actor_name: string;
  action: string;
  created_at: string;
};

function actorNear(rows: InvoiceActivityRow[], action: string, at: string | null): string | null {
  if (!at) return null;
  const target = Date.parse(at);
  const matches = rows
    .filter((row) => row.action === action)
    .toSorted((left, right) => {
      const leftGap = Math.abs(Date.parse(left.created_at) - target);
      const rightGap = Math.abs(Date.parse(right.created_at) - target);
      return leftGap - rightGap;
    });
  return matches[0]?.actor_name?.trim() || null;
}

/**
 * Payment history, reminder summary and recent activity for one invoice.
 * Every read is scoped to the tenant, and names are looked up only for user
 * ids that came from this invoice's own rows. A final money state or total is
 * read from the server, never added up on the screen.
 */
export async function getInvoiceOverview(
  supabase: SupabaseClient,
  tenantId: string,
  invoice: InvoiceOverviewInvoice,
  reminders: InvoiceReminderLogRow[],
): Promise<Result<InvoiceOverview>> {
  const belongs = await query<{ id: string } | null>(() =>
    supabase
      .from("customer_invoices")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("id", invoice.id)
      .maybeSingle(),
  );
  if (!belongs.ok) return belongs;
  if (!belongs.data) {
    return {
      ok: true,
      data: {
        payments: [],
        reminderSummary: { sentCount: 0, lastSentAt: null },
        activity: [],
      },
    };
  }

  const actorIds = [
    ...invoice.payments.map((payment) => payment.recordedBy),
    ...reminders.map((reminder) => reminder.createdBy),
  ].filter((id): id is string => Boolean(id));

  const [activityResult, countResult, latestResult, names] = await Promise.all([
    query<InvoiceActivityRow[]>(() =>
      supabase
        .from("activity_log")
        .select("id, actor_name, action, created_at")
        .eq("tenant_id", tenantId)
        .eq("target_type", "invoice")
        .eq("target_label", invoice.number)
        .order("created_at", { ascending: false })
        .limit(50),
    ),
    countCustomerInvoiceReminders(supabase, tenantId, invoice.id),
    query<{ sent_at: string | null } | null>(() =>
      supabase
        .from("customer_invoice_reminders")
        .select("sent_at")
        .eq("tenant_id", tenantId)
        .eq("invoice_id", invoice.id)
        .eq("status", "sent")
        .not("sent_at", "is", null)
        .order("sent_at", { ascending: false })
        .limit(1)
        .maybeSingle<{ sent_at: string | null }>(),
    ),
    profileNames(actorIds),
  ]);

  if (!activityResult.ok) return activityResult;
  if (!countResult.ok) return countResult;
  if (!latestResult.ok) return latestResult;

  const activityRows = activityResult.data ?? [];
  const nameFor = (id: string | null): string | null => {
    if (!id) return null;
    const name = names.get(id)?.trim();
    return name ? name : null;
  };

  const payments: InvoicePaymentWithRecorder[] = invoice.payments.map((payment) => ({
    ...payment,
    recordedByName:
      nameFor(payment.recordedBy) ??
      actorNear(activityRows, "payment.recorded", payment.createdAt),
  }));

  const remindersWithActors = reminders.map((reminder) => ({
    ...reminder,
    actorName:
      reminder.stage === "auto_3_days"
        ? "Automatic"
        : (nameFor(reminder.createdBy) ?? "Team member"),
  }));

  const activity = buildInvoiceHistory({
    state: invoice.state,
    sentAt: invoice.sentAt,
    paidAt: invoice.paidAt,
    voidedAt: invoice.voidedAt,
    currency: invoice.currency,
    payments,
    reminders: remindersWithActors,
    createdAt: invoice.createdAt,
    totalCents: invoice.totalCents,
    paidByPayments: invoice.paidByPayments,
    creatorName: actorNear(activityRows, "invoice.created", invoice.createdAt),
    senderName: actorNear(activityRows, "invoice.sent", invoice.sentAt),
    paidByName: actorNear(activityRows, "invoice.paid", invoice.paidAt),
    voidedByName: actorNear(activityRows, "invoice.voided", invoice.voidedAt),
  });

  return {
    ok: true,
    data: {
      payments,
      reminderSummary: {
        sentCount: countResult.data,
        lastSentAt: latestResult.data?.sent_at ?? null,
      },
      activity,
    },
  };
}
