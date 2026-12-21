import "server-only";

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
import { mailFailureLine, senderFailureLine } from "@/lib/mail-failure-words";
import { newQuoteToken, sendQuoteMail } from "@/lib/mail/quote-send";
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
 * new-link press writes a fresh token, and a closed quote refuses both. The
 * write claims the row against the state this send read, so a racing answer
 * or a second simultaneous press is refused before any mail leaves.
 */
export async function sendQuoteToCustomer(
  admin: SupabaseClient,
  input: SendQuoteInput,
): Promise<SendQuoteResult> {
  const now = input.now ?? new Date();
  const missingSender = senderFailureLine(input.from);
  if (missingSender) return { status: "failed", message: missingSender };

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
  const token = reuse ? (liveToken as string) : newQuoteToken();

  // The write claims the send against the exact row this send read. A customer
  // answer or another send between the read and this write makes it fail, so
  // the answer stands and no second mail leaves.
  const written = await writeQuoteLink(admin, input.tenant.id, quote.id, token, now, input.today, {
    status: quote.status,
    token: quote.token,
    updatedAt: quote.updatedAt,
  });
  if (!written.ok) return { status: "failed", message: QUOTE_SEND.failed };
  if (!written.data) {
    const latest = await getQuoteForSend(admin, input.tenant.id, quote.id);
    if (
      latest.ok &&
      latest.data &&
      quoteClosed(latest.data.status, latest.data.validUntil, input.today, latest.data.answerSource)
    ) {
      return { status: "failed", message: QUOTE_SEND.closed };
    }
    return { status: "failed", message: QUOTE_SEND.changed };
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
    await restoreQuoteBeforeSend(
      admin,
      input.tenant.id,
      quote.id,
      {
        token: quote.token,
        tokenUsedAt: quote.tokenUsedAt,
        status: quote.status,
        sentAt: quote.sentAt,
        answerSource: quote.answerSource,
      },
      token,
    );
    return { status: "failed", message: mailFailureLine(sent.message) };
  }

  return { status: "sent", message: QUOTE_SEND.sent };
}
