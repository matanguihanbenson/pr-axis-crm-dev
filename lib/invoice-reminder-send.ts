import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AUTOMATIC_ACTOR, recordActivity } from "@/lib/db/activity";
import {
  claimCustomerInvoiceSend,
  getCustomerInvoiceForSend,
  markCustomerInvoiceSent,
  releaseCustomerInvoiceSend,
  type CustomerInvoiceForSend,
} from "@/lib/db/customer-invoice-links";
import { planFeatureRefusal, planLimitRefusal } from "@/lib/db/limits";
import type { TenantStatus } from "@/lib/db/types";
import { readInvoiceReminderContact } from "@/lib/invoice-reminder-contact";
import { buildInvoiceAttachment } from "@/lib/invoice-pdf";
import {
  hasRecentManualReminder,
  INVOICE_REMINDER,
} from "@/lib/invoice-reminders";
import { invoiceTotalWords } from "@/lib/invoice-words";
import { newInvoiceToken, sendInvoiceReminderMail } from "@/lib/mail/invoice-send";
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
  token: string | null;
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

export type SentInvoiceReminderRow = {
  id: string;
  stage: "manual" | "auto_3_days";
  reminderDay: string;
  toEmail: string;
  sentAt: string;
  createdBy: string | null;
};

export type SendInvoiceReminderResult =
  | {
      ok: true;
      id: string;
      reminder: SentInvoiceReminderRow;
      invoiceNumber: string;
      contactId: string | null;
      invoiceState: "draft" | "sent";
    }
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
 * invoice id from another business is not found. Automatic reminders still
 * wait for a sent invoice past its due day; a hand-sent reminder can go on any
 * unpaid draft or sent invoice.
 */
async function validateTarget(
  admin: SupabaseClient,
  tenantId: string,
  invoiceId: string,
  day: string,
  options: { mode: "manual" | "auto"; now?: Date },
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
  if (invoice.state === "paid") {
    return { ok: false, error: INVOICE_REMINDER.paid, retryable: false };
  }
  if (invoice.state === "void") {
    return { ok: false, error: INVOICE_REMINDER.void, retryable: false };
  }
  if (options.mode === "auto") {
    if (invoice.state === "draft") {
      return { ok: false, error: INVOICE_REMINDER.draft, retryable: false };
    }
    if (invoice.state !== "sent") {
      return { ok: false, error: INVOICE_REMINDER.notFound, retryable: false };
    }
    if (!(invoice.dueDate < day)) {
      return { ok: false, error: INVOICE_REMINDER.notOverdue, retryable: false };
    }
  } else if (invoice.state !== "draft" && invoice.state !== "sent") {
    return { ok: false, error: INVOICE_REMINDER.notFound, retryable: false };
  }
  if (invoice.owedCents <= 0) {
    return { ok: false, error: INVOICE_REMINDER.noMoney, retryable: false };
  }
  if (!invoice.contactId) {
    return { ok: false, error: INVOICE_REMINDER.noEmail, retryable: false };
  }

  const contact = await readInvoiceReminderContact(admin, tenantId, invoice.contactId);
  if (!contact.ok) {
    return { ok: false, error: INVOICE_REMINDER.failed, retryable: true };
  }
  if (contact.data.refusal) {
    return { ok: false, error: contact.data.refusal, retryable: false };
  }
  const toEmail = contact.data.email ?? invoice.contactEmail;
  if (!toEmail) {
    return { ok: false, error: INVOICE_REMINDER.noEmail, retryable: false };
  }
  if (options.mode === "auto" && !invoice.token) {
    return { ok: false, error: INVOICE_REMINDER.failed, retryable: false };
  }

  if (options.mode === "manual") {
    const recent = await admin
      .from("customer_invoice_reminders")
      .select("id, stage, status, sent_at, created_at")
      .eq("tenant_id", tenantId)
      .eq("invoice_id", invoice.id)
      .eq("stage", "manual")
      .in("status", ["sent", "queued"])
      .order("created_at", { ascending: false })
      .limit(10);
    if (recent.error) {
      return { ok: false, error: INVOICE_REMINDER.failed, retryable: true };
    }
    if (hasRecentManualReminder(recent.data ?? [], options.now ?? new Date())) {
      return { ok: false, error: INVOICE_REMINDER.tooSoon, retryable: false };
    }
  }

  return {
    ok: true,
    data: {
      tenant,
      invoice,
      contactId: invoice.contactId,
      toEmail,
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
  if (!token) return { ok: false, error: INVOICE_REMINDER.failed, retryable: false };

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
    const error =
      sent.reason === "paused"
        ? INVOICE_REMINDER.mailPaused
        : sent.reason === "provider"
          ? INVOICE_REMINDER.providerRefused
          : sent.reason === "cap"
            ? sent.message || INVOICE_REMINDER.failed
            : INVOICE_REMINDER.failed;
    return { ok: false, error, retryable: true };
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
 * Press "Send a reminder now" for one invoice. An unpaid draft or sent invoice
 * can be reminded by hand at most once per ten minutes. A failed send removes
 * the claim so the owner can try again right away.
 */
export async function sendCustomerInvoiceReminder(
  admin: SupabaseClient,
  input: SendInvoiceReminderInput,
): Promise<SendInvoiceReminderResult> {
  const now = input.now ?? new Date();
  const target = await validateTarget(admin, input.tenantId, input.invoiceId, input.day, {
    mode: "manual",
    now,
  });
  if (!target.ok) return { ok: false, error: target.error };

  let issuedToken: string | null = null;
  let promoteDraft = false;
  const invoice = target.data.invoice;
  if (!target.data.token) {
    const token = newInvoiceToken();
    if (invoice.state === "draft") {
      const claimed = await claimCustomerInvoiceSend(admin, input.tenantId, invoice.id, token);
      if (!claimed.ok) return { ok: false, error: INVOICE_REMINDER.failed };
      if (!claimed.data) return { ok: false, error: INVOICE_REMINDER.notFound };
      issuedToken = token;
      promoteDraft = true;
      target.data.token = token;
    } else if (invoice.state === "sent") {
      const updated = await admin
        .from("customer_invoices")
        .update({ token })
        .eq("tenant_id", input.tenantId)
        .eq("id", invoice.id)
        .eq("state", "sent")
        .is("token", null)
        .select("id");
      if (updated.error) return { ok: false, error: INVOICE_REMINDER.failed };
      if (!updated.data || updated.data.length !== 1) {
        return { ok: false, error: INVOICE_REMINDER.notFound };
      }
      issuedToken = token;
      target.data.token = token;
    }
  }

  const claimed = await admin
    .from("customer_invoice_reminders")
    .insert({
      tenant_id: input.tenantId,
      invoice_id: invoice.id,
      stage: "manual",
      reminder_day: input.day,
      to_email: target.data.toEmail,
      status: "queued",
      created_by: input.actorId ?? null,
    })
    .select("id")
    .maybeSingle<{ id: string }>();

  if (claimed.error) {
    if (issuedToken) {
      if (promoteDraft) {
        await releaseCustomerInvoiceSend(admin, input.tenantId, invoice.id, issuedToken);
      } else {
        await admin
          .from("customer_invoices")
          .update({ token: null })
          .eq("tenant_id", input.tenantId)
          .eq("id", invoice.id)
          .eq("state", "sent")
          .eq("token", issuedToken);
      }
    }
    if (claimed.error.code === "23505") {
      return { ok: false, error: INVOICE_REMINDER.tooSoon };
    }
    return { ok: false, error: INVOICE_REMINDER.failed };
  }
  if (!claimed.data) return { ok: false, error: INVOICE_REMINDER.failed };

  const rowId = claimed.data.id;
  const delivered = await deliverClaimedReminder(admin, {
    rowId,
    target: target.data,
    messageKey: `invoice-reminder:${invoice.id}:manual:${rowId}`,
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
    if (issuedToken) {
      if (promoteDraft) {
        await releaseCustomerInvoiceSend(admin, input.tenantId, invoice.id, issuedToken);
      } else {
        await admin
          .from("customer_invoices")
          .update({ token: null })
          .eq("tenant_id", input.tenantId)
          .eq("id", invoice.id)
          .eq("state", "sent")
          .eq("token", issuedToken);
      }
    }
    return { ok: false, error: delivered.error };
  }

  if (promoteDraft && issuedToken) {
    await markCustomerInvoiceSent(admin, input.tenantId, invoice.id, issuedToken, now);
  }

  const sentAt = now.toISOString();
  return {
    ok: true,
    id: rowId,
    reminder: {
      id: rowId,
      stage: "manual",
      reminderDay: input.day,
      toEmail: target.data.toEmail,
      sentAt,
      createdBy: input.actorId ?? null,
    },
    invoiceNumber: invoice.number,
    contactId: invoice.contactId,
    invoiceState: "sent",
  };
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
    const target = await validateTarget(admin, row.tenant_id, row.invoice_id, row.reminder_day, {
      mode: "auto",
    });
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
    await recordActivity({
      tenantId: row.tenant_id,
      actor: AUTOMATIC_ACTOR,
      action: "invoice.reminded",
      targetType: "invoice",
      targetLabel: target.data.invoice.number || "Unknown invoice",
    });
    sent += 1;
  }

  return { ok: true, sent, skipped, failed };
}
