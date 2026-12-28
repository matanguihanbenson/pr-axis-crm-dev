import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getCustomerInvoiceForSend,
} from "@/lib/db/customer-invoice-links";
import { planLimitRefusal } from "@/lib/db/limits";
import type { Tenant } from "@/lib/db/types";
import { INVOICE_RECEIPT, receiptPaidWords } from "@/lib/invoice-receipt";
import { invoiceLink, newInvoiceToken, sendInvoiceReceiptMail } from "@/lib/mail/invoice-send";
import { emailBusinessFacts } from "@/lib/mail/email-template-facts";
import type { MailProvider } from "@/lib/mail/providers/types";
import { dayInZone, dateWords } from "@/lib/quotes-words";

export type SendInvoiceReceiptInput = {
  tenantId: string;
  invoiceId: string;
  timeZone: string;
  from: string;
  now?: Date;
  provider?: MailProvider;
};

export type SendInvoiceReceiptResult =
  | { ok: true; toEmail: string; number: string; usedTemplate: boolean }
  | { ok: false; error: string };

/**
 * One receipt for one paid invoice. The invoice is read with its customer in
 * one read, the shared email allowance is checked, then the shared sender
 * writes the mail row and sends. Nothing on the invoice changes; a refusal
 * reads plainly and leaves the invoice as it was.
 */
export async function sendCustomerInvoiceReceipt(
  admin: SupabaseClient,
  input: SendInvoiceReceiptInput,
): Promise<SendInvoiceReceiptResult> {
  const now = input.now ?? new Date();
  const found = await getCustomerInvoiceForSend(admin, input.tenantId, input.invoiceId);
  if (!found.ok) return { ok: false, error: INVOICE_RECEIPT.failed };
  if (!found.data) return { ok: false, error: INVOICE_RECEIPT.notFound };

  const invoice = found.data;
  if (invoice.state === "void") return { ok: false, error: INVOICE_RECEIPT.voided };
  if (invoice.state !== "paid") return { ok: false, error: INVOICE_RECEIPT.notPaid };

  const toEmail = invoice.contactEmail?.trim() ?? "";
  if (!toEmail) return { ok: false, error: INVOICE_RECEIPT.noEmail };

  const allowanceRefusal = await planLimitRefusal(admin, input.tenantId, "emails_month", {
    add: 1,
  });
  if (allowanceRefusal) return { ok: false, error: allowanceRefusal };

  const currency = invoice.currency;
  const paidWords = receiptPaidWords(invoice.paidCents, invoice.totalCents, currency);
  const paidDay = dayInZone(invoice.paidAt ?? now.toISOString(), input.timeZone);

  // The business facts for a saved receipt template come from the tenant joined
  // on the invoice, so no second read is needed here.
  const business = emailBusinessFacts({
    business_name: invoice.brand.businessName ?? "",
    business_phone: invoice.brand.businessPhone,
    contact_phone: invoice.brand.contactPhone,
    contact_email: invoice.brand.contactEmail,
    booking_link: invoice.brand.bookingLink,
    logo_url: invoice.brand.logoUrl,
  } as unknown as Tenant);

  const token = invoice.token ?? newInvoiceToken();
  const sent = await sendInvoiceReceiptMail(admin, {
    tenantId: input.tenantId,
    contactId: invoice.contactId ?? "",
    to: toEmail,
    businessName: invoice.brand.businessName ?? "",
    personName: invoice.contactName,
    number: invoice.number,
    paidWords,
    paidOnWords: dateWords(paidDay),
    link: invoiceLink(token),
    business,
    from: input.from,
    // One row per press, so Ana can send the receipt again when asked.
    messageKey: `invoice-receipt:${invoice.id}:${now.getTime()}`,
    now,
    ...(input.provider ? { provider: input.provider } : {}),
  });

  if (!sent.ok) {
    const error =
      sent.reason === "paused"
        ? INVOICE_RECEIPT.paused
        : sent.reason === "provider"
          ? INVOICE_RECEIPT.refused
          : sent.reason === "cap"
            ? sent.message || INVOICE_RECEIPT.usedUp
            : INVOICE_RECEIPT.failed;
    return { ok: false, error };
  }

  return { ok: true, toEmail, number: invoice.number, usedTemplate: sent.usedTemplate ?? false };
}
