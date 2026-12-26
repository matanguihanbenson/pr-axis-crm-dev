import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { claimQuoteChase, restoreQuoteAfterChase } from "@/lib/db/quote-chase";
import { getQuoteForSend } from "@/lib/db/quote-links";
import { todayIn } from "@/lib/db/quotes";
import type { Tenant } from "@/lib/db/types";
import { mailFailureLine, senderFailureLine } from "@/lib/mail-failure-words";
import { emailBusinessFacts } from "@/lib/mail/email-template-facts";
import { sendQuoteChaseMail } from "@/lib/mail/quote-send";
import type { MailProvider } from "@/lib/mail/providers/types";
import {
  QUOTE_CHASE,
  dayInZone,
  quoteClosed,
  quoteTotalWords,
  validUntilWords,
} from "@/lib/quotes-words";

/** "It has been waiting for 9 days.", or null when the send day is today. */
function chaseWaitedWords(sentAt: string | null, today: string): string | undefined {
  if (!sentAt) return undefined;
  const days = Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${sentAt.slice(0, 10)}T00:00:00Z`)) / 86_400_000,
  );
  if (days <= 0) return undefined;
  return `It has been waiting for ${days === 1 ? "1 day" : `${days} days`}.`;
}

export type ChaseQuoteResult = {
  status: "sent" | "failed";
  message: string;
  usedTemplate?: boolean;
};

export type ChaseQuoteTenant = Pick<
  Tenant,
  "id" | "business_name" | "currency_code" | "timezone"
> & {
  contact_email?: string | null;
  business_phone?: string | null;
  contact_phone?: string | null;
  booking_link?: string | null;
  logo_url?: string | null;
};

export type ChaseQuoteInput = {
  tenant: ChaseQuoteTenant;
  quoteId: string;
  from: string;
  today: string;
  timeZone?: string;
  now?: Date;
  provider?: MailProvider;
};

/**
 * One press sends one follow-up on the quote's own live link. The row claim
 * allows one chase per quote per business day, and a failed send puts the
 * claim back so the owner can try again.
 */
export async function chaseQuoteToCustomer(
  admin: SupabaseClient,
  input: ChaseQuoteInput,
): Promise<ChaseQuoteResult> {
  const now = input.now ?? new Date();
  const timeZone = input.timeZone ?? input.tenant.timezone ?? "UTC";
  const missingSender = senderFailureLine(input.from);
  if (missingSender) return { status: "failed", message: missingSender };

  const found = await getQuoteForSend(admin, input.tenant.id, input.quoteId);
  if (!found.ok || !found.data) return { status: "failed", message: QUOTE_CHASE.failed };

  const quote = found.data;
  if (quote.status === "accepted" || quote.status === "declined") {
    return { status: "failed", message: QUOTE_CHASE.answered };
  }
  if (quoteClosed(quote.status, quote.validUntil, input.today, quote.answerSource)) {
    return { status: "failed", message: QUOTE_CHASE.expired };
  }
  if (quote.status !== "sent") return { status: "failed", message: QUOTE_CHASE.notSent };
  if (!quote.contactEmail) return { status: "failed", message: QUOTE_CHASE.noEmail };
  if (!quote.token || quote.tokenUsedAt) {
    return { status: "failed", message: QUOTE_CHASE.noLink };
  }
  if (quote.lastChasedAt && dayInZone(quote.lastChasedAt, timeZone) === input.today) {
    return { status: "failed", message: QUOTE_CHASE.sameDay };
  }

  const claimedAt = now.toISOString();
  const claimed = await claimQuoteChase(admin, {
    tenantId: input.tenant.id,
    quoteId: quote.id,
    today: input.today,
    timeZone,
    now,
  });
  if (!claimed.ok) return { status: "failed", message: QUOTE_CHASE.failed };
  if (!claimed.data) {
    const latest = await getQuoteForSend(admin, input.tenant.id, quote.id);
    if (latest.ok && latest.data) {
      if (latest.data.status === "accepted" || latest.data.status === "declined") {
        return { status: "failed", message: QUOTE_CHASE.answered };
      }
      if (quoteClosed(latest.data.status, latest.data.validUntil, input.today, latest.data.answerSource)) {
        return { status: "failed", message: QUOTE_CHASE.expired };
      }
      if (
        latest.data.lastChasedAt &&
        dayInZone(latest.data.lastChasedAt, timeZone) === input.today
      ) {
        return { status: "failed", message: QUOTE_CHASE.sameDay };
      }
    }
    return { status: "failed", message: QUOTE_CHASE.changed };
  }

  const business = emailBusinessFacts({
    business_name: input.tenant.business_name,
    business_phone: input.tenant.business_phone ?? null,
    contact_phone: input.tenant.contact_phone ?? null,
    contact_email: input.tenant.contact_email ?? null,
    booking_link: input.tenant.booking_link ?? null,
    logo_url: input.tenant.logo_url ?? null,
  } as unknown as Tenant);

  const sent = await sendQuoteChaseMail(admin, {
    tenantId: input.tenant.id,
    quoteId: quote.id,
    contactId: quote.contactId ?? "",
    to: quote.contactEmail,
    businessName: input.tenant.business_name,
    personName: quote.contactName,
    number: quote.number,
    title: quote.title,
    totalWords: quoteTotalWords(quote.totalCents, input.tenant.currency_code ?? null),
    token: quote.token,
    holdsWords: validUntilWords(quote.validUntil),
    waitedWords: chaseWaitedWords(quote.sentAt, input.today),
    from: input.from,
    business,
    now,
    ...(input.provider ? { provider: input.provider } : {}),
  });

  if (!sent.ok) {
    await restoreQuoteAfterChase(admin, {
      tenantId: input.tenant.id,
      quoteId: quote.id,
      previousLastChasedAt: quote.lastChasedAt,
      claimedAt,
    });
    return { status: "failed", message: mailFailureLine(sent.message) };
  }

  return { status: "sent", message: QUOTE_CHASE.sent, usedTemplate: sent.usedTemplate };
}
