import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  claimCustomerInvoiceSend,
  getCustomerInvoiceForSend,
  markCustomerInvoiceSent,
  releaseCustomerInvoiceSend,
} from "@/lib/db/customer-invoice-links";
import { planFeatureRefusal } from "@/lib/db/limits";
import { mailFailureLine } from "@/lib/mail-failure-words";
import type { Tenant } from "@/lib/db/types";
import { buildInvoiceAttachment } from "@/lib/invoice-pdf";
import { INVOICE_SEND, invoiceTotalWords } from "@/lib/invoice-words";
import { dateWords } from "@/lib/quotes-words";
import { newInvoiceToken, sendInvoiceMail } from "@/lib/mail/invoice-send";
import type { MailProvider } from "@/lib/mail/providers/types";

export type SendInvoiceResult = { status: "sent" | "failed"; message: string };

export type SendInvoiceInput = {
  tenant: Pick<Tenant, "id" | "business_name" | "currency_code">;
  invoiceId: string;
  from: string;
  now?: Date;
  provider?: MailProvider;
};

/**
 * One press sends one invoice mail and marks the draft sent. The token is
 * claimed first, so a second press or a racing press cannot send it again.
 * When the mail does not go out, the claim is released and the invoice stays a
 * draft; the failed message row keeps the whole mail and link.
 */
export async function sendInvoiceToCustomer(
  admin: SupabaseClient,
  input: SendInvoiceInput,
): Promise<SendInvoiceResult> {
  const now = input.now ?? new Date();
  const tenantId = input.tenant.id;
  const found = await getCustomerInvoiceForSend(admin, tenantId, input.invoiceId);
  if (!found.ok || !found.data) return { status: "failed", message: INVOICE_SEND.failed };

  const invoice = found.data;
  if (invoice.state !== "draft") {
    return {
      status: "failed",
      message: invoice.state === "sent" ? INVOICE_SEND.alreadySent : INVOICE_SEND.closed,
    };
  }
  if (!invoice.contactEmail) return { status: "failed", message: INVOICE_SEND.noEmail };

  const pdfRefusal = await planFeatureRefusal(admin, tenantId, "invoice_pdf_attachment");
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
          business_name: invoice.brand.businessName ?? input.tenant.business_name,
          logo_url: invoice.brand.logoUrl,
          theme: invoice.brand.theme,
          mode: invoice.brand.mode,
        },
      });
  if (!pdfRefusal && !attachment) return { status: "failed", message: INVOICE_SEND.failed };

  const token = newInvoiceToken();
  const claimed = await claimCustomerInvoiceSend(admin, tenantId, invoice.id, token);
  if (!claimed.ok) return { status: "failed", message: INVOICE_SEND.failed };
  if (!claimed.data) return { status: "failed", message: INVOICE_SEND.notDraft };

  const sent = await sendInvoiceMail(admin, {
    tenantId,
    contactId: invoice.contactId ?? "",
    to: invoice.contactEmail,
    businessName: input.tenant.business_name,
    personName: invoice.contactName,
    number: invoice.number,
    dueDateWords: dateWords(invoice.dueDate),
    totalWords: invoiceTotalWords(
      invoice.totalCents,
      input.tenant.currency_code ?? invoice.currency,
    ),
    note: invoice.note,
    token,
    from: input.from,
    ...(attachment ? { attachment } : {}),
    now,
    ...(input.provider ? { provider: input.provider } : {}),
  });

  if (!sent.ok) {
    await releaseCustomerInvoiceSend(admin, tenantId, invoice.id, token);
    // The shared sender already names why the mail stopped; this passes that
    // reason to the screen instead of the same line for every cause.
    return { status: "failed", message: mailFailureLine(sent.message) };
  }

  const marked = await markCustomerInvoiceSent(admin, tenantId, invoice.id, token, now);
  if (!marked.ok || !marked.data) {
    await releaseCustomerInvoiceSend(admin, tenantId, invoice.id, token);
    return { status: "failed", message: INVOICE_SEND.failed };
  }

  return { status: "sent", message: INVOICE_SEND.sent };
}
