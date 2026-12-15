import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getCustomerInvoiceForSend, type CustomerInvoiceForSend } from "@/lib/db/customer-invoice-links";
import { planFeatureRefusal, planLimitRefusal } from "@/lib/db/limits";
import type { TenantStatus } from "@/lib/db/types";
import { buildInvoiceAttachment } from "@/lib/invoice-pdf";
import { INVOICE_REMINDER } from "@/lib/invoice-reminders";
import { invoiceTotalWords } from "@/lib/invoice-words";
import { sendInvoiceReminderMail } from "@/lib/mail/invoice-send";
import type { MailProvider } from "@/lib/mail/providers/types";
import { dateWords } from "@/lib/quotes-words";
import type { ModeId, ThemeId } from "@/lib/themes";

type TenantReminderRow = {
  id: string;
  business_name: string;
  logo_url: string | null;
  theme: ThemeId;
  mode: ModeId;
  currency_code: string | null;
  status: TenantStatus;
  deleted_at: string | null;
};

type ReminderTarget = {
  tenant: TenantReminderRow;
  invoice: CustomerInvoiceForSend;
  contactId: string;
  toEmail: string;
  token: string;
};

type TargetFailure = { ok: false; error: string; retryable: boolean };

type TargetResult = { ok: true; data: ReminderTarget } | TargetFailure;

type DeliveryResult = { ok: true } | { ok: false; error: string; retryable: boolean };

export type SendInvoiceReminderInput = {
  tenantId: string;
  invoiceId: string;
  /** The business's today, YYYY-MM-DD. */
  day: string;
  from: string;
  actorId?: string | null;
  now?: Date;
  provider?: MailProvider;
};

export type SendInvoiceReminderResult =
  | { ok: true; id: string }
  | { ok: false; error: string };

export type ProcessQueuedRemindersInput = {
  from: string;
  now?: Date;
  provider?: MailProvider;
  limit?: number;
};

export type ProcessQueuedRemindersResult =
  | { ok: true; sent: number; skipped: number; failed: number }
  | { ok: false; error: string };

function tenantStatusRefusal(status: TenantStatus): string | null {
  if (status === "active") return null;
  if (status === "paused") return INVOICE_REMINDER.paused;
  if (status === "offboarded") return INVOICE_REMINDER.offboarded;
  return INVOICE_REMINDER.inactive;
}

/**
 * Check every quiet rule before any reminder row is claimed or any mail is
 * built. The invoice lookup is always scoped to the given business, so an
 * invoice id from another business is not found.
 */
async function validateTarget(
  admin: SupabaseClient,
  tenantId: string,
  invoiceId: string,
  day: string,
): Promise<TargetResult> {
  const tenantRead = await admin
    .from("tenants")
    .select("id, business_name, logo_url, theme, mode, currency_code, status, deleted_at")
    .eq("id", tenantId)
    .maybeSingle<TenantReminderRow>();
  if (tenantRead.error) {
    return { ok: false, error: INVOICE_REMINDER.failed, retryable: true };
  }
  if (!tenantRead.data || tenantRead.data.deleted_at) {
    return { ok: false, error: INVOICE_REMINDER.notFound, retryable: false };
  }
  const tenant = tenantRead.data;
  const statusRefusal = tenantStatusRefusal(tenant.status);
  if (statusRefusal) return { ok: false, error: statusRefusal, retryable: false };

  const found = await getCustomerInvoiceForSend(admin, tenantId, invoiceId);
  if (!found.ok) {
    return { ok: false, error: INVOICE_REMINDER.failed, retryable: true };
  }
  if (!found.data) {
    return { ok: false, error: INVOICE_REMINDER.notFound, retryable: false };
  }
  const invoice = found.data;
  if (invoice.state === "draft") {
    return { ok: false, error: INVOICE_REMINDER.draft, retryable: false };
  }
  if (invoice.state === "paid") {
    return { ok: false, error: INVOICE_REMINDER.paid, retryable: false };
  }
  if (invoice.state === "void") {
    return { ok: false, error: INVOICE_REMINDER.void, retryable: false };
  }
  if (invoice.state !== "sent") {
    return { ok: false, error: INVOICE_REMINDER.notFound, retryable: false };
  }
  if (invoice.owedCents <= 0) {
    return { ok: false, error: INVOICE_REMINDER.noMoney, retryable: false };
  }
  if (!(invoice.dueDate < day)) {
    return { ok: false, error: INVOICE_REMINDER.notOverdue, retryable: false };
  }
  if (!invoice.contactId || !invoice.contactEmail) {
    return { ok: false, error: INVOICE_REMINDER.noEmail, retryable: false };
  }
  if (!invoice.token) {
    return { ok: false, error: INVOICE_REMINDER.failed, retryable: false };
  }

  return {
    ok: true,
    data: {
      tenant,
      invoice,
      contactId: invoice.contactId,
      toEmail: invoice.contactEmail,
      token: invoice.token,
    },
  };
}

/**
 * One delivery for a claimed reminder row. It calls the shared email
 * allowance, then the shared mail sender, then marks the row sent.
 */
async function deliverClaimedReminder(
  admin: SupabaseClient,
  input: {
    rowId: string;
    target: ReminderTarget;
    messageKey: string;
    from: string;
    now: Date;
    provider?: MailProvider;
  },
): Promise<DeliveryResult> {
  const { tenant, invoice, contactId, toEmail, token } = input.target;

  // Shared email allowance. A reminder counts as email use like any other mail.
  const allowanceRefusal = await planLimitRefusal(admin, tenant.id, "emails_month", { add: 1 });
  if (allowanceRefusal) {
    return { ok: false, error: allowanceRefusal, retryable: true };
  }

  // Reuse the invoice PDF builder when the plan includes PDF attachment and it
  // works; otherwise send the plain link.
  const pdfRefusal = await planFeatureRefusal(admin, tenant.id, "invoice_pdf_attachment");
  const attachment = pdfRefusal
    ? null
    : await buildInvoiceAttachment({
        number: invoice.number,
        customerName: invoice.contactName ?? invoice.companyName,
        companyName: invoice.companyName,
        issueDate: invoice.issueDate,
        dueDate: invoice.dueDate,
        currency: invoice.currency,
        note: invoice.note,
        state: invoice.state,
        totalCents: invoice.totalCents,
        paidCents: invoice.paidCents,
        owedCents: invoice.owedCents,
        lines: invoice.lines,
        brand: {
          business_name: tenant.business_name,
          logo_url: tenant.logo_url,
          theme: tenant.theme,
          mode: tenant.mode,
        },
      });

  const sent = await sendInvoiceReminderMail(admin, {
    tenantId: tenant.id,
    contactId,
    to: toEmail,
    businessName: tenant.business_name,
    personName: invoice.contactName,
    number: invoice.number,
    dueDateWords: dateWords(invoice.dueDate),
    owedWords: invoiceTotalWords(invoice.owedCents, tenant.currency_code ?? invoice.currency),
    token,
    from: input.from,
    messageKey: input.messageKey,
    ...(attachment ? { attachment } : {}),
    now: input.now,
    ...(input.provider ? { provider: input.provider } : {}),
  });

  if (!sent.ok) {
    return {
      ok: false,
      error: sent.message || INVOICE_REMINDER.failed,
      retryable: true,
    };
  }

  const logged = await admin
    .from("customer_invoice_reminders")
    .update({
      status: "sent",
      sent_at: input.now.toISOString(),
      message_id: sent.messageId,
      last_error: null,
    })
    .eq("id", input.rowId)
    .eq("tenant_id", tenant.id);
  if (logged.error) {
    // The mail left through the outbox; the row keeps the retry key safe.
    return { ok: false, error: INVOICE_REMINDER.failed, retryable: true };
  }

  return { ok: true };
}

/**
 * Press "Send a reminder" for one invoice. The insert is the claim: the unique
 * manual-day index lets one attempt per invoice per day, so a second press or
 * a racing press returns the plain refusal and sends nothing. A failed send
 * removes the claim so the owner can try again.
 */
export async function sendCustomerInvoiceReminder(
  admin: SupabaseClient,
  input: SendInvoiceReminderInput,
): Promise<SendInvoiceReminderResult> {
  const target = await validateTarget(admin, input.tenantId, input.invoiceId, input.day);
  if (!target.ok) return { ok: false, error: target.error };

  const now = input.now ?? new Date();
  const claimed = await admin
    .from("customer_invoice_reminders")
    .insert({
      tenant_id: input.tenantId,
      invoice_id: target.data.invoice.id,
      stage: "manual",
      reminder_day: input.day,
      to_email: target.data.toEmail,
      status: "queued",
      created_by: input.actorId ?? null,
    })
    .select("id")
    .maybeSingle<{ id: string }>();

  if (claimed.error) {
    if (claimed.error.code === "23505") {
      return { ok: false, error: INVOICE_REMINDER.alreadyToday };
    }
    return { ok: false, error: INVOICE_REMINDER.failed };
  }
  if (!claimed.data) return { ok: false, error: INVOICE_REMINDER.failed };

  const rowId = claimed.data.id;
  const delivered = await deliverClaimedReminder(admin, {
    rowId,
    target: target.data,
    messageKey: `invoice-reminder:${target.data.invoice.id}:manual:${input.day}`,
    from: input.from,
    now,
    provider: input.provider,
  });

  if (!delivered.ok) {
    await admin
      .from("customer_invoice_reminders")
      .delete()
      .eq("id", rowId)
      .eq("tenant_id", input.tenantId);
    return { ok: false, error: delivered.error };
  }

  return { ok: true, id: rowId };
}

/**
 * Deliver automatic reminder rows queued by the database job. Each invoice has
 * one auto row, so a second queue run adds nothing. A quiet-rule refusal marks
 * the row skipped; a plan or provider failure leaves it queued for a retry.
 */
export async function processQueuedInvoiceReminders(
  admin: SupabaseClient,
  input: ProcessQueuedRemindersInput,
): Promise<ProcessQueuedRemindersResult> {
  const queued = await admin
    .from("customer_invoice_reminders")
    .select("id, tenant_id, invoice_id, reminder_day, to_email")
    .eq("stage", "auto_3_days")
    .eq("status", "queued")
    .order("created_at", { ascending: true })
    .limit(input.limit ?? 100);
  if (queued.error) return { ok: false, error: INVOICE_REMINDER.failed };

  const now = input.now ?? new Date();
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const row of (queued.data ?? []) as Array<{
    id: string;
    tenant_id: string;
    invoice_id: string;
    reminder_day: string;
  }>) {
    const target = await validateTarget(admin, row.tenant_id, row.invoice_id, row.reminder_day);
    if (!target.ok) {
      if (target.retryable) {
        failed += 1;
        await admin
          .from("customer_invoice_reminders")
          .update({ last_error: target.error })
          .eq("id", row.id)
          .eq("tenant_id", row.tenant_id)
          .eq("status", "queued");
      } else {
        skipped += 1;
        await admin
          .from("customer_invoice_reminders")
          .update({ status: "skipped", last_error: target.error })
          .eq("id", row.id)
          .eq("tenant_id", row.tenant_id)
          .eq("status", "queued");
      }
      continue;
    }

    const delivered = await deliverClaimedReminder(admin, {
      rowId: row.id,
      target: target.data,
      messageKey: `invoice-reminder:${row.invoice_id}:auto_3_days`,
      from: input.from,
      now,
      provider: input.provider,
    });
    if (!delivered.ok) {
      failed += 1;
      await admin
        .from("customer_invoice_reminders")
        .update(
          delivered.retryable
            ? { last_error: delivered.error }
            : { status: "skipped", last_error: delivered.error },
        )
        .eq("id", row.id)
        .eq("tenant_id", row.tenant_id)
        .eq("status", "queued");
      continue;
    }
    sent += 1;
  }

  return { ok: true, sent, skipped, failed };
}
