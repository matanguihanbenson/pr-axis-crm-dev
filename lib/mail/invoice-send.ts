import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createOutboundMessage, markMessageResult } from "@/lib/db/messages";
import { sendMail, type MailSendReason, type SendFailureReason } from "@/lib/mail/send";
import type { OutboundAttachment } from "@/lib/mail/outbound";
import type { MailProvider } from "@/lib/mail/providers/types";
import { APP_ORIGIN } from "@/lib/onboarding";
import { INVOICE_PUBLIC } from "@/lib/invoice-words";

/**
 * The one mail an invoice sends. It carries the business name, the invoice
 * number, the due day, the total and one link to the customer's invoice page.
 */

/**
 * `mail_outbox.reason` is free text, but the shared sender's `MailSendReason`
 * does not list an invoice yet and `lib/mail/send.ts` belongs to another
 * owner. The value passes through untouched, so the outbox row says `invoice`.
 */
const INVOICE_REASON = "invoice" as MailSendReason;

/** The page the customer opens. The token is the whole permission. */
export function invoiceLink(token: string, origin: string = APP_ORIGIN): string {
  return `${origin.replace(/\/+$/, "")}/i/${token}`;
}

export function invoiceMailSubject(businessName: string, number: string): string {
  return `${businessName}: invoice ${number}`;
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

export type InvoiceSendResult =
  | { ok: true; messageId: string }
  | { ok: false; message: string; reason: SendFailureReason | "message" };

// A refused address also lands in the held-mail path, so the business can see
// the whole invoice mail and link there and nothing is lost. The failed
// message row is still kept as the send record.
async function holdRefusedInvoiceMail(
  admin: SupabaseClient,
  input: InvoiceSendInput,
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
    thread_key: `invoice:${input.token}`,
    provider_message_id: `invoice-held:${input.token}`,
    mail_check: {},
    state: "held",
    held_reason: "provider_refused",
    received_at: (input.now ?? new Date()).toISOString(),
  });
}

// Every send writes a mail row first, so a refusal leaves a failed row with
// the whole mail and the invoice stays as it was.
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

  const created = await createOutboundMessage(admin, input.tenantId, {
    contactId: input.contactId,
    channel: "email",
    body,
    subject,
  });
  if (!created.ok) return { ok: false, message: created.error.message, reason: "message" };

  const sent = await sendMail(
    admin,
    {
      tenantId: input.tenantId,
      reason: INVOICE_REASON,
      messageKey: `invoice:${input.token}`,
      draft: {
        from: { address: input.from, name: input.businessName },
        to: [input.to],
        subject,
        text: body,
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
        await holdRefusedInvoiceMail(admin, input, subject, body);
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
