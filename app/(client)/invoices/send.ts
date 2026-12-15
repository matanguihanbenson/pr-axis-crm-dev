import "server-only";

import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  claimCustomerInvoiceSend,
  getCustomerInvoiceForSend,
  markCustomerInvoiceSent,
  releaseCustomerInvoiceSend,
} from "@/lib/db/customer-invoice-links";
import type { Tenant } from "@/lib/db/types";
import {
  buildInvoicePdf,
  invoicePdfFacts,
  invoicePdfFilename,
  loadInvoiceLogo,
  PDF_ATTACHMENT_TYPE,
} from "@/lib/invoice-pdf";
import { INVOICE_SEND, invoiceTotalWords } from "@/lib/invoice-words";
import { dateWords } from "@/lib/quotes-words";
import { sendInvoiceMail } from "@/lib/mail/invoice-send";
import type { OutboundAttachment } from "@/lib/mail/outbound";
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
  const found = await getCustomerInvoiceForSend(admin, input.tenant.id, input.invoiceId);
  if (!found.ok || !found.data) return { status: "failed", message: INVOICE_SEND.failed };

  const invoice = found.data;
  if (invoice.state !== "draft") {
    return {
      status: "failed",
      message: invoice.state === "sent" ? INVOICE_SEND.alreadySent : INVOICE_SEND.closed,
    };
  }
  if (!invoice.contactEmail) return { status: "failed", message: INVOICE_SEND.noEmail };

  let attachment: OutboundAttachment;
  try {
    const logo = await loadInvoiceLogo(invoice.brand.logoUrl);
    const facts = invoicePdfFacts(
      {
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
      },
      {
        businessName: invoice.brand.businessName ?? input.tenant.business_name,
        logoUrl: invoice.brand.logoUrl,
        theme: invoice.brand.theme,
        mode: invoice.brand.mode,
      },
      logo,
    );
    const bytes = await buildInvoicePdf(facts);
    attachment = {
      filename: invoicePdfFilename(
        invoice.number,
        invoice.contactName ?? invoice.companyName,
      ),
      contentType: PDF_ATTACHMENT_TYPE,
      content: bytes,
    };
  } catch {
    return { status: "failed", message: INVOICE_SEND.failed };
  }

  const token = randomBytes(24).toString("hex");
  const claimed = await claimCustomerInvoiceSend(admin, input.tenant.id, invoice.id, token);
  if (!claimed.ok) return { status: "failed", message: INVOICE_SEND.failed };
  if (!claimed.data) return { status: "failed", message: INVOICE_SEND.notDraft };

  const sent = await sendInvoiceMail(admin, {
    tenantId: input.tenant.id,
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
    attachment,
    now,
    ...(input.provider ? { provider: input.provider } : {}),
  });

  if (!sent.ok) {
    await releaseCustomerInvoiceSend(admin, input.tenant.id, invoice.id, token);
    return { status: "failed", message: INVOICE_SEND.failed };
  }

  const marked = await markCustomerInvoiceSent(admin, input.tenant.id, invoice.id, token, now);
  if (!marked.ok || !marked.data) {
    await releaseCustomerInvoiceSend(admin, input.tenant.id, invoice.id, token);
    return { status: "failed", message: INVOICE_SEND.failed };
  }

  return { status: "sent", message: INVOICE_SEND.sent };
}
