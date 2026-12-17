import type { MailRow } from "@/lib/db/mail";
import type { VerifiedSender } from "@/lib/db/mail-senders";
import { canReplyOnThread, isAutoSubmitted } from "./checks";
import type { OutboundDraft } from "./outbound";

export type ReplyFailure =
  | "auto_submitted"
  | "reply_cap"
  | "not_forwarded"
  | "wrong_tenant";

export type ReplyInput = {
  row: Pick<MailRow, "tenant_id" | "state" | "subject" | "body_text" | "thread_key">;
  from: { address: string; name?: string | null };
  verified: VerifiedSender;
  text: string;
  autoSubmitted?: string | null;
  lastReplyAt?: string | null;
  cc?: string[];
  bcc?: string[];
  date?: Date;
};

const DOMAIN_PATTERN =
  /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** Our own reply domain, read at call time so a test or a host can set it. */
export function replyDomain(): string | null {
  const domain = process.env.MAIL_REPLY_DOMAIN?.trim().toLowerCase();
  if (!domain || !DOMAIN_PATTERN.test(domain)) return null;
  return domain;
}

export function replyAddressFor(token: string): string | null {
  const domain = replyDomain();
  if (!domain || !/^[0-9a-f]{32}$/.test(token)) return null;
  return `reply+${token}@${domain}`;
}

/**
 * The inbound reply address for one business: `<slug>@<reply domain>`. It is
 * null until the inbound address is configured, so nothing hardcoded is ever
 * put on a CRM email.
 */
export function tenantReplyAddress(slug: string): string | null {
  const domain = replyDomain();
  const code = slug.trim().toLowerCase();
  if (!domain || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(code)) return null;
  return `${code}@${domain}`;
}

/**
 * The reply plan. It reads only the stored verified sender. The reply address
 * is added by `sendMail` from the token, and `sendMail` builds the bytes.
 */
export function planReply(
  input: ReplyInput,
): { ok: true; draft: OutboundDraft } | { ok: false; reason: ReplyFailure } {
  if (isAutoSubmitted(input.autoSubmitted)) {
    return { ok: false, reason: "auto_submitted" };
  }
  if (!canReplyOnThread(input.lastReplyAt, input.date ?? new Date())) {
    return { ok: false, reason: "reply_cap" };
  }
  if (input.row.state !== "forwarded") {
    return { ok: false, reason: "not_forwarded" };
  }
  if (input.verified.tenantId !== input.row.tenant_id) {
    return { ok: false, reason: "wrong_tenant" };
  }

  return {
    ok: true,
    draft: {
      from: input.from,
      to: [input.verified.address],
      ...(input.cc === undefined ? {} : { cc: input.cc }),
      ...(input.bcc === undefined ? {} : { bcc: input.bcc }),
      subject: `Re: ${input.row.subject}`,
      text: input.text,
      ...(input.date === undefined ? {} : { date: input.date }),
    },
  };
}
