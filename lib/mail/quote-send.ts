import "server-only";

import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listEmailTemplates } from "@/lib/db/email-templates";
import { createOutboundMessage, markMessageResult } from "@/lib/db/messages";
import {
  draftFromTemplate,
  type EmailBlock,
  type EmailBusinessFacts,
  type EmailTemplateRecord,
} from "@/lib/email-templates";
import { renderEmailTemplate } from "@/lib/mail/email-template-render";
import { sendMail, type MailSendReason } from "@/lib/mail/send";
import type { MailProvider } from "@/lib/mail/providers/types";
import { APP_ORIGIN } from "@/lib/onboarding";

/**
 * The one mail a quote sends, with its words here and not in the screen. It
 * names the business, the quote, the total and one link, and it asks for an
 * answer. It never says the customer signed, agreed or paid.
 */

/**
 * `mail_outbox.reason` is free text, but the shared sender's `MailSendReason`
 * union does not list a quote yet and `lib/mail/send.ts` belongs to another
 * owner. The value passes through untouched, so the outbox row says `quote`.
 */
const QUOTE_REASON = "quote" as MailSendReason;
const QUOTE_CHASE_REASON = "quote_chase" as MailSendReason;

/** A new 48-character random token, never the quote id. */
export function newQuoteToken(): string {
  return randomBytes(24).toString("hex");
}

/** The page the customer opens. The token is the whole permission. */
export function quoteLink(token: string, origin: string = APP_ORIGIN): string {
  return `${origin.replace(/\/+$/, "")}/q/${token}`;
}

export function quoteMailSubject(businessName: string, number: string): string {
  return `${businessName}: quote ${number}`;
}

export type QuoteMailCopy = {
  businessName: string;
  personName: string | null;
  number: string;
  title: string;
  totalWords: string;
  link: string;
  holdsWords: string;
  waitedWords?: string;
};

function firstName(name: string | null): string {
  const first = (name ?? "").trim().split(/\s+/)[0] ?? "";
  return first || "there";
}

export function quoteMailBody(copy: QuoteMailCopy): string {
  return [
    `Hi ${firstName(copy.personName)},`,
    "",
    `${copy.businessName} put a price together for ${copy.title}.`,
    "",
    `Quote ${copy.number}: ${copy.title}`,
    `Total: ${copy.totalWords}`,
    copy.waitedWords,
    copy.holdsWords,
    "",
    `Open this link to see the quote: ${copy.link}`,
    "",
    "Thank you,",
    copy.businessName,
  ].join("\n");
}

export type QuoteSendInput = {
  tenantId: string;
  contactId: string;
  to: string;
  businessName: string;
  personName: string | null;
  number: string;
  title: string;
  totalWords: string;
  token: string;
  holdsWords: string;
  waitedWords?: string;
  from: string;
  now?: Date;
  provider?: MailProvider;
};

// Every send writes a mail row first, so a failure leaves a failed row and the
// quote stays as it was.
export async function sendQuoteMail(
  admin: SupabaseClient,
  input: QuoteSendInput,
): Promise<{ ok: true; messageId: string } | { ok: false; message: string }> {
  const link = quoteLink(input.token);
  const subject = quoteMailSubject(input.businessName, input.number);
  const body = quoteMailBody({
    businessName: input.businessName,
    personName: input.personName,
    number: input.number,
    title: input.title,
    totalWords: input.totalWords,
    link,
    holdsWords: input.holdsWords,
    waitedWords: input.waitedWords,
  });

  const created = await createOutboundMessage(admin, input.tenantId, {
    contactId: input.contactId,
    channel: "email",
    body,
    subject,
  });
  if (!created.ok) return { ok: false, message: created.error.message };

  const sent = await sendMail(
    admin,
    {
      tenantId: input.tenantId,
      reason: QUOTE_REASON,
      messageKey: `quote:${input.token}`,
      draft: {
        from: { address: input.from, name: input.businessName },
        to: [input.to],
        subject,
        text: body,
      },
    },
    input.provider ? { provider: input.provider } : {},
  );

  if (!sent.ok) {
    await markMessageResult(admin, created.data.id, {
      status: "failed",
      providerError: sent.message,
    });
    return { ok: false, message: sent.message };
  }

  await markMessageResult(admin, created.data.id, {
    status: "sent",
    providerMessageId: sent.providerMessageId,
  });
  return { ok: true, messageId: created.data.id };
}

export function quoteChaseMailSubject(businessName: string, number: string): string {
  return `Following up on quote ${number} from ${businessName}`;
}

export function quoteChaseMailBody(copy: QuoteMailCopy): string {
  return [
    `Hi ${firstName(copy.personName)},`,
    "",
    `I wanted to follow up on quote ${copy.number} for ${copy.title} from ${copy.businessName}.`,
    `Total: ${copy.totalWords}`,
    copy.waitedWords,
    copy.holdsWords,
    "",
    `Open this link to see the quote: ${copy.link}`,
    "",
    "If you have any questions, just reply to this email.",
    "",
    "Thank you,",
    copy.businessName,
  ].join("\n");
}

const QUOTE_LINK_TAG = /\{\{\s*quote\.link\s*\}\}/;

function templateText(template: EmailTemplateRecord): string {
  const parts = [template.subject];
  for (const block of template.blocks as EmailBlock[]) {
    if (block.type === "heading" || block.type === "text" || block.type === "footer") {
      parts.push(block.text);
    } else if (block.type === "button") {
      parts.push(block.label, block.url);
    } else if (block.type === "image") {
      parts.push(block.alt, block.link);
    }
  }
  return parts.join("\n");
}

/** The newest saved template that links to a quote, such as Quote follow up. */
export function savedQuoteChaseTemplate(
  templates: readonly EmailTemplateRecord[],
): EmailTemplateRecord | null {
  return templates.find((template) => QUOTE_LINK_TAG.test(templateText(template))) ?? null;
}

export type QuoteChaseMailInput = {
  tenantId: string;
  quoteId: string;
  contactId: string;
  to: string;
  businessName: string;
  personName: string | null;
  number: string;
  title: string;
  totalWords: string;
  token: string;
  holdsWords: string;
  waitedWords?: string;
  from: string;
  business: EmailBusinessFacts;
  now?: Date;
  provider?: MailProvider;
};

export async function sendQuoteChaseMail(
  admin: SupabaseClient,
  input: QuoteChaseMailInput,
): Promise<{ ok: true; messageId: string; usedTemplate: boolean } | { ok: false; message: string }> {
  const now = input.now ?? new Date();
  const link = quoteLink(input.token);
  let subject = quoteChaseMailSubject(input.businessName, input.number);
  let body = quoteChaseMailBody({
    businessName: input.businessName,
    personName: input.personName,
    number: input.number,
    title: input.title,
    totalWords: input.totalWords,
    link,
    holdsWords: input.holdsWords,
  });
  let html: string | undefined;
  let usedTemplate = false;

  const templates = await listEmailTemplates(admin, input.tenantId);
  const template = templates.ok ? savedQuoteChaseTemplate(templates.data) : null;
  if (template) {
    try {
      const rendered = await renderEmailTemplate(
        draftFromTemplate(template),
        input.business,
        { name: input.personName ?? "", email: input.to },
        {
          "quote.number": input.number,
          "quote.amount": input.totalWords,
          "quote.link": link,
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

  const created = await createOutboundMessage(admin, input.tenantId, {
    contactId: input.contactId,
    channel: "email",
    body,
    subject,
  });
  if (!created.ok) return { ok: false, message: created.error.message };

  const sent = await sendMail(
    admin,
    {
      tenantId: input.tenantId,
      reason: QUOTE_CHASE_REASON,
      messageKey: `quote-chase:${input.quoteId}:${now.getTime()}`,
      draft: {
        from: { address: input.from, name: input.businessName },
        to: [input.to],
        subject,
        text: body,
        ...(html ? { html } : {}),
      },
    },
    input.provider ? { provider: input.provider } : {},
  );

  if (!sent.ok) {
    await markMessageResult(admin, created.data.id, {
      status: "failed",
      providerError: sent.message,
    });
    return { ok: false, message: sent.message };
  }

  await markMessageResult(admin, created.data.id, {
    status: "sent",
    providerMessageId: sent.providerMessageId,
  });
  return { ok: true, messageId: created.data.id, usedTemplate };
}
