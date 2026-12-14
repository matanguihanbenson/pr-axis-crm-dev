import "server-only";

import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  QUOTE_CUSTOMER,
  QUOTE_SEND,
  dateWords,
  quoteTotalWords,
  quoteView,
  validUntilWords,
} from "@/lib/quotes-words";
import {
  getQuoteForSend,
  restoreQuoteBeforeSend,
  writeQuoteLink,
} from "@/lib/db/quote-links";
import type { Tenant } from "@/lib/db/types";
import { sendQuoteMail } from "@/lib/mail/quote-send";
import type { MailProvider } from "@/lib/mail/providers/types";

export type SendQuoteResult = { status: "sent" | "failed"; message: string };

export type SendQuoteInput = {
  tenant: Pick<Tenant, "id" | "business_name" | "currency_code">;
  quoteId: string;
  from: string;
  today: string;
  now?: Date;
  provider?: MailProvider;
};

/**
 * One press sends one mail with one link. The quote keeps its old token until
 * the provider takes the mail, so a failure leaves the quote as it was and the
 * next press can try again.
 */
export async function sendQuoteToCustomer(
  admin: SupabaseClient,
  input: SendQuoteInput,
): Promise<SendQuoteResult> {
  const now = input.now ?? new Date();
  const found = await getQuoteForSend(admin, input.tenant.id, input.quoteId);
  if (!found.ok) return { status: "failed", message: QUOTE_SEND.failed };
  if (!found.data) return { status: "failed", message: QUOTE_SEND.failed };

  const quote = found.data;
  const view = quoteView(quote.status, quote.validUntil, input.today, quote.answerSource);
  if (view.expired && quote.validUntil) {
    return { status: "failed", message: QUOTE_CUSTOMER.ended(dateWords(quote.validUntil)) };
  }
  if (quote.answerSource || quote.status === "accepted" || quote.status === "declined") {
    return { status: "failed", message: QUOTE_SEND.answered };
  }
  if (!quote.contactEmail) return { status: "failed", message: QUOTE_SEND.noEmail };

  const token = randomBytes(24).toString("hex");
  const written = await writeQuoteLink(admin, input.tenant.id, quote.id, token, now);
  if (!written.ok || !written.data) {
    return { status: "failed", message: QUOTE_SEND.failed };
  }

  const sent = await sendQuoteMail(admin, {
    tenantId: input.tenant.id,
    contactId: quote.contactId ?? "",
    to: quote.contactEmail,
    businessName: input.tenant.business_name,
    personName: quote.contactName,
    number: quote.number,
    title: quote.title,
    totalWords: quoteTotalWords(quote.totalCents, input.tenant.currency_code ?? null),
    token,
    holdsWords: validUntilWords(quote.validUntil),
    from: input.from,
    now,
    ...(input.provider ? { provider: input.provider } : {}),
  });

  if (!sent.ok) {
    await restoreQuoteBeforeSend(admin, input.tenant.id, quote.id, {
      token: quote.token,
      status: quote.status,
      sentAt: quote.sentAt,
    });
    return { status: "failed", message: QUOTE_SEND.failed };
  }

  return { status: "sent", message: QUOTE_SEND.sent };
}
