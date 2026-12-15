import "server-only";

import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  QUOTE_SEND,
  quoteClosed,
  quoteTotalWords,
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
  newLink?: boolean;
};

/**
 * One press sends one mail. A live link is sent again as it is, so a second
 * press cannot replace the link a customer already holds. Only an explicit
 * new-link press writes a fresh token, and a closed quote refuses both.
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
  if (quoteClosed(quote.status, quote.validUntil, input.today, quote.answerSource)) {
    return { status: "failed", message: QUOTE_SEND.closed };
  }
  if (!quote.contactEmail) return { status: "failed", message: QUOTE_SEND.noEmail };

  const liveToken = quote.token && !quote.tokenUsedAt ? quote.token : null;
  const reuse = !input.newLink && Boolean(liveToken);
  let token: string;
  let wrote = false;

  if (reuse) {
    token = liveToken as string;
  } else {
    token = randomBytes(24).toString("hex");
    const written = await writeQuoteLink(admin, input.tenant.id, quote.id, token, now, input.today);
    if (!written.ok) return { status: "failed", message: QUOTE_SEND.failed };
    if (!written.data) return { status: "failed", message: QUOTE_SEND.closed };
    wrote = true;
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
    if (wrote) {
      await restoreQuoteBeforeSend(admin, input.tenant.id, quote.id, {
        token: quote.token,
        tokenUsedAt: quote.tokenUsedAt,
        status: quote.status,
        sentAt: quote.sentAt,
        answerSource: quote.answerSource,
      });
    }
    return { status: "failed", message: QUOTE_SEND.failed };
  }

  return { status: "sent", message: QUOTE_SEND.sent };
}
