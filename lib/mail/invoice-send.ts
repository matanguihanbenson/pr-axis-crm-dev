import "server-only";

import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listEmailTemplates } from "@/lib/db/email-templates";
import { createOutboundMessage, markMessageResult } from "@/lib/db/messages";
import {
  draftFromTemplate,
  type EmailBusinessFacts,
  type EmailTemplateRecord,
} from "@/lib/email-templates";
import { renderEmailTemplate } from "@/lib/mail/email-template-render";
import { sendMail, type MailSendReason, type SendFailureReason } from "@/lib/mail/send";
import type { OutboundAttachment } from "@/lib/mail/outbound";
import type { MailProvider } from "@/lib/mail/providers/types";
import { APP_ORIGIN } from "@/lib/onboarding";
import { INVOICE_PUBLIC } from "@/lib/invoice-words";

/**
 * The mail an invoice sends and the mail a late invoice reminder sends. Both
 * carry the business name and one link to the customer's invoice page.
 */

/**
 * `mail_outbox.reason` is free text, but the shared sender's `MailSendReason`
 * does not list an invoice yet and `lib/mail/send.ts` belongs to another
 * owner. The value passes through untouched, so the outbox row says `invoice`
 * or `invoice_reminder`.
 */
const INVOICE_REASON = "invoice" as MailSendReason;
const REMINDER_REASON = "invoice_reminder" as MailSendReason;
const RECEIPT_REASON = "invoice_receipt" as MailSendReason;

/**
 * A fresh random invoice link token. It is 48 hex characters, never the
 * invoice id, and the page's only permission.
 */
export function newInvoiceToken(): string {
  return randomBytes(24).toString("hex");
}

/** The page the customer opens. The token is the whole permission. */
export function invoiceLink(token: string, origin: string = APP_ORIGIN): string {
  return `${origin.replace(/\/+$/, "")}/i/${token}`;
}

export function invoiceMailSubject(businessName: string, number: string): string {
  return `${businessName}: invoice ${number}`;
}

export function invoiceReminderMailSubject(businessName: string, number: string): string {
  return `${businessName}: reminder for invoice ${number}`;
}

export function invoiceReceiptMailSubject(businessName: string, number: string): string {
  return `${businessName}: receipt for invoice ${number}`;
}

export type InvoiceMailCopy = {
  businessName: string;
  personName: string | null;
  number: string;
  dueDateWords: string;
  totalWords: string;
  link: string;
  note: string | null;
};

export type InvoiceReminderMailCopy = {
  businessName: string;
  personName: string | null;
  number: string;
  dueDateWords: string;
  owedWords: string;
  link: string;
};

function firstName(name: string | null): string {
  const first = (name ?? "").trim().split(/\s+/)[0] ?? "";
  return first || "there";
}

export function invoiceMailBody(copy: InvoiceMailCopy): string {
  return [
    `Hi ${firstName(copy.personName)},`,
    "",
    `${copy.businessName} sent you an invoice.`,
    "",
    `Invoice ${copy.number}`,
    `Due day: ${copy.dueDateWords}`,
    `Total: ${copy.totalWords}`,
    ...(copy.note ? [`Note: ${copy.note}`] : []),
    "",
    `Open this link to see the invoice: ${copy.link}`,
    INVOICE_PUBLIC.billed,
    "",
    "Thank you,",
    copy.businessName,
  ].join("\n");
}

export function invoiceReminderMailBody(copy: InvoiceReminderMailCopy): string {
  return [
    `Hi ${firstName(copy.personName)},`,
    "",
    `This is a reminder that invoice ${copy.number} from ${copy.businessName} is still open.`,
    "",
    `Invoice ${copy.number}`,
    `Still owed: ${copy.owedWords}`,
    `Due day: ${copy.dueDateWords}`,
    "",
    `Open this link to see the invoice: ${copy.link}`,
    "",
    "Thank you,",
    copy.businessName,
  ].join("\n");
}

export type InvoiceSendInput = {
  tenantId: string;
  contactId: string;
  to: string;
  businessName: string;
  personName: string | null;
  number: string;
  dueDateWords: string;
  totalWords: string;
  note: string | null;
  token: string;
  from: string;
  /** The invoice PDF; one file named after the invoice and customer. */
  attachment?: OutboundAttachment;
  now?: Date;
  provider?: MailProvider;
};

export type InvoiceReceiptMailCopy = {
  businessName: string;
  personName: string | null;
  number: string;
  paidWords: string;
  paidOnWords: string;
};

/** The short receipt a paid invoice sends. It names the business and the paid day. */
export function invoiceReceiptMailBody(copy: InvoiceReceiptMailCopy): string {
  return [
    `Hi ${firstName(copy.personName)},`,
    "",
    `Thank you for your payment. This is your receipt from ${copy.businessName}.`,
    "",
    `Invoice ${copy.number}`,
    `Total paid: ${copy.paidWords}`,
    `Paid on: ${copy.paidOnWords}`,
    "",
    "Thank you,",
    copy.businessName,
  ].join("\n");
}

export type InvoiceReminderSendInput = {
  tenantId: string;
  contactId: string;
  to: string;
  businessName: string;
  personName: string | null;
  number: string;
  dueDateWords: string;
  owedWords: string;
  token: string;
  from: string;
  /** The outbox retry key; one key per invoice and reminder stage. */
  messageKey: string;
  attachment?: OutboundAttachment;
  now?: Date;
  provider?: MailProvider;
};

export type InvoiceSendResult =
  | { ok: true; messageId: string }
  | { ok: false; message: string; reason: SendFailureReason | "message" };

export type InvoiceReceiptSendInput = {
  tenantId: string;
  contactId: string;
  to: string;
  businessName: string;
  personName: string | null;
  number: string;
  paidWords: string;
  paidOnWords: string;
  /** The invoice link, when the invoice has one; a receipt does not need it. */
  link: string | null;
  business: EmailBusinessFacts;
  from: string;
  /** One outbox key per press, so a second receipt writes its own row. */
  messageKey: string;
  now?: Date;
  provider?: MailProvider;
};

type DeliveryInput = {
  tenantId: string;
  contactId: string;
  to: string;
  businessName: string;
  from: string;
  subject: string;
  body: string;
  messageKey: string;
  threadKey: string;
  heldKey: string;
  reason: MailSendReason;
  attachment?: OutboundAttachment;
  html?: string;
  now?: Date;
  provider?: MailProvider;
};

// A refused address also lands in the held-mail path, so the business can see
// the whole mail and link there and nothing is lost. The failed message row is
// still kept as the send record.
async function holdRefusedInvoiceMail(
  admin: SupabaseClient,
  input: Pick<DeliveryInput, "tenantId" | "to" | "from" | "threadKey" | "heldKey" | "now">,
  subject: string,
  body: string,
): Promise<void> {
  await admin.from("mail_messages").insert({
    tenant_id: input.tenantId,
    tenant_code: input.tenantId,
    address: input.to,
    sender: input.from,
    subject,
    body_text: body,
    thread_key: input.threadKey,
    provider_message_id: input.heldKey,
    mail_check: {},
    state: "held",
    held_reason: "provider_refused",
    received_at: (input.now ?? new Date()).toISOString(),
  });
}

// Every send writes a mail row first, so a refusal leaves a failed row with
// the whole mail and the invoice stays as it was.
async function deliverInvoiceMail(
  admin: SupabaseClient,
  input: DeliveryInput,
): Promise<InvoiceSendResult> {
  const created = await createOutboundMessage(admin, input.tenantId, {
    contactId: input.contactId,
    channel: "email",
    body: input.body,
    subject: input.subject,
  });
  if (!created.ok) return { ok: false, message: created.error.message, reason: "message" };

  const sent = await sendMail(
    admin,
    {
      tenantId: input.tenantId,
      reason: input.reason,
      messageKey: input.messageKey,
      draft: {
        from: { address: input.from, name: input.businessName },
        to: [input.to],
        subject: input.subject,
        text: input.body,
        ...(input.html ? { html: input.html } : {}),
        ...(input.attachment ? { attachments: [input.attachment] } : {}),
      },
    },
    input.provider ? { provider: input.provider } : {},
  );

  if (!sent.ok) {
    await markMessageResult(admin, created.data.id, {
      status: "failed",
      providerError: sent.message,
    });
    if (sent.reason === "provider") {
      try {
        await holdRefusedInvoiceMail(admin, input, input.subject, input.body);
      } catch {
        // The failed message row above already keeps the whole mail.
      }
    }
    return { ok: false, message: sent.message, reason: sent.reason };
  }

  await markMessageResult(admin, created.data.id, {
    status: "sent",
    providerMessageId: sent.providerMessageId,
  });
  return { ok: true, messageId: created.data.id };
}

export async function sendInvoiceMail(
  admin: SupabaseClient,
  input: InvoiceSendInput,
): Promise<InvoiceSendResult> {
  const link = invoiceLink(input.token);
  const subject = invoiceMailSubject(input.businessName, input.number);
  const body = invoiceMailBody({
    businessName: input.businessName,
    personName: input.personName,
    number: input.number,
    dueDateWords: input.dueDateWords,
    totalWords: input.totalWords,
    link,
    note: input.note,
  });

  return deliverInvoiceMail(admin, {
    tenantId: input.tenantId,
    contactId: input.contactId,
    to: input.to,
    businessName: input.businessName,
    from: input.from,
    subject,
    body,
    messageKey: `invoice:${input.token}`,
    threadKey: `invoice:${input.token}`,
    heldKey: `invoice-held:${input.token}`,
    reason: INVOICE_REASON,
    attachment: input.attachment,
    now: input.now,
    provider: input.provider,
  });
}

/** The newest saved template of the receipt kind, such as Plain receipt. */
export function savedInvoiceReceiptTemplate(
  templates: readonly EmailTemplateRecord[],
): EmailTemplateRecord | null {
  return templates.find((template) => template.kind === "receipt") ?? null;
}

/**
 * The receipt for a paid invoice. When the business saved a receipt template,
 * its words are used; otherwise the short plain receipt above goes out. Either
 * way the mail leaves through the same sender and the same outbox row.
 */
export async function sendInvoiceReceiptMail(
  admin: SupabaseClient,
  input: InvoiceReceiptSendInput,
): Promise<InvoiceSendResult & { usedTemplate?: boolean }> {
  let subject = invoiceReceiptMailSubject(input.businessName, input.number);
  let body = invoiceReceiptMailBody({
    businessName: input.businessName,
    personName: input.personName,
    number: input.number,
    paidWords: input.paidWords,
    paidOnWords: input.paidOnWords,
  });
  let html: string | undefined;
  let usedTemplate = false;

  const templates = await listEmailTemplates(admin, input.tenantId);
  const template = templates.ok ? savedInvoiceReceiptTemplate(templates.data) : null;
  if (template) {
    try {
      const rendered = await renderEmailTemplate(
        draftFromTemplate(template),
        input.business,
        { name: input.personName ?? "", email: input.to },
        {
          "invoice.number": input.number,
          "invoice.amount": input.paidWords,
          "invoice.link": input.link ?? "",
          "payment.amount": input.paidWords,
          "payment.date": input.paidOnWords,
        },
      );
      subject = rendered.subject || subject;
      body = rendered.text || body;
      html = rendered.html || undefined;
      usedTemplate = true;
    } catch {
      usedTemplate = false;
    }
  }

  const sent = await deliverInvoiceMail(admin, {
    tenantId: input.tenantId,
    contactId: input.contactId,
    to: input.to,
    businessName: input.businessName,
    from: input.from,
    subject,
    body,
    messageKey: input.messageKey,
    threadKey: `invoice-receipt:${input.messageKey}`,
    heldKey: `invoice-receipt-held:${input.messageKey}`,
    reason: RECEIPT_REASON,
    html,
    now: input.now,
    provider: input.provider,
  });
  return sent.ok ? { ...sent, usedTemplate } : sent;
}

export async function sendInvoiceReminderMail(
  admin: SupabaseClient,
  input: InvoiceReminderSendInput,
): Promise<InvoiceSendResult> {
  const link = invoiceLink(input.token);
  const subject = invoiceReminderMailSubject(input.businessName, input.number);
  const body = invoiceReminderMailBody({
    businessName: input.businessName,
    personName: input.personName,
    number: input.number,
    dueDateWords: input.dueDateWords,
    owedWords: input.owedWords,
    link,
  });

  return deliverInvoiceMail(admin, {
    tenantId: input.tenantId,
    contactId: input.contactId,
    to: input.to,
    businessName: input.businessName,
    from: input.from,
    subject,
    body,
    messageKey: input.messageKey,
    threadKey: `invoice-reminder:${input.token}:${input.messageKey}`,
    heldKey: `invoice-reminder-held:${input.messageKey}`,
    reason: REMINDER_REASON,
    attachment: input.attachment,
    now: input.now,
    provider: input.provider,
  });
}
