import { formatAddress, type AddressFailure } from "./address";
import { cleanHeaderValue, encodeSubject, type HeaderFailure } from "./headers";

declare const cleanMailBrand: unique symbol;

/**
 * The exact bytes we would hand a provider. The brand cannot be written from
 * outside this file, so `buildOutboundMessage` is the only constructor.
 */
export type CleanMail = {
  readonly [cleanMailBrand]: true;
  readonly raw: string;
  readonly envelope: MailEnvelope;
  /** The formatted From line, for a provider that takes fields, not MIME. */
  readonly from: string;
  /** The subject as plain text, before the RFC 2047 encode. */
  readonly subjectText: string;
  readonly text: string;
  readonly replyTo: string | null;
  readonly headers: Readonly<Record<string, string>>;
};

export type MailEnvelope = {
  from: string;
  to: string[];
  cc: string[];
  bcc: string[];
};

export type BuildFailure =
  | AddressFailure
  | HeaderFailure
  | "no_recipient"
  | "too_many_recipients"
  | "body"
  | "date";

export type BuildResult =
  | { ok: true; message: CleanMail }
  | { ok: false; reason: BuildFailure };

export type OutboundDraft = {
  from: { address: string; name?: string | null };
  to: string[];
  /** Cc is written only when the caller passes this array. */
  cc?: string[];
  /** Bcc is written only when the caller passes this array. */
  bcc?: string[];
  subject: string;
  text: string;
  /** A mailbox we control, so the answer comes back through the token check. */
  replyTo?: string;
  date?: Date;
  /** Marks a forward so an automatic reply does not start a mail loop. */
  autoSubmitted?: boolean;
};

const RECIPIENT_LIMIT = 50;

const normalizeText = (value: unknown): string | null => {
  if (typeof value !== "string" || value.includes("\x00")) return null;
  return value.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n/g, "\r\n");
};

type RecipientFailure = AddressFailure | "no_recipient" | "too_many_recipients";

const checkRecipients = (
  list: unknown,
): { ok: true; value: string[] } | { ok: false; reason: RecipientFailure } => {
  if (!Array.isArray(list) || list.length === 0) {
    return { ok: false, reason: "no_recipient" };
  }
  if (list.length > RECIPIENT_LIMIT) {
    return { ok: false, reason: "too_many_recipients" };
  }
  const values: string[] = [];
  for (const item of list) {
    const checked = formatAddress(item);
    if (!checked.ok) return checked;
    values.push(checked.value);
  }
  return { ok: true, value: values };
};

/**
 * One message from checked values only. A header value that fails the clean
 * stops the build; nothing is fixed silently and nothing is sent.
 */
export function buildOutboundMessage(draft: OutboundDraft): BuildResult {
  const from = formatAddress(draft.from?.address, draft.from?.name);
  if (!from.ok) return from;

  const to = checkRecipients(draft.to);
  if (!to.ok) return to;

  const cc = draft.cc === undefined ? { ok: true as const, value: [] } : checkRecipients(draft.cc);
  if (!cc.ok) return cc;

  const bcc =
    draft.bcc === undefined ? { ok: true as const, value: [] } : checkRecipients(draft.bcc);
  if (!bcc.ok) return bcc;

  const subjectPlain = cleanHeaderValue(draft.subject);
  if (!subjectPlain.ok) return subjectPlain;
  const subject = encodeSubject(subjectPlain.value);
  if (!subject.ok) return subject;

  let replyTo: string | null = null;
  if (draft.replyTo !== undefined) {
    const checkedReplyTo = formatAddress(draft.replyTo);
    if (!checkedReplyTo.ok) return checkedReplyTo;
    replyTo = checkedReplyTo.value;
  }

  const body = normalizeText(draft.text);
  if (body === null) return { ok: false, reason: "body" };

  const date = draft.date ?? new Date();
  if (Number.isNaN(date.getTime())) return { ok: false, reason: "date" };

  const headers: Record<string, string> = draft.autoSubmitted
    ? { "Auto-Submitted": "auto-forwarded" }
    : {};
  const lines = [
    `From: ${from.value}`,
    `To: ${to.value.join(", ")}`,
    ...(cc.value.length > 0 ? [`Cc: ${cc.value.join(", ")}`] : []),
    ...(bcc.value.length > 0 ? [`Bcc: ${bcc.value.join(", ")}`] : []),
    `Subject: ${subject.value}`,
    ...(replyTo === null ? [] : [`Reply-To: ${replyTo}`]),
    `Date: ${date.toUTCString()}`,
    ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`),
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: 8bit",
  ];

  const message: CleanMail = {
    raw: `${lines.join("\r\n")}\r\n\r\n${body}`,
    envelope: {
      from: draft.from.address,
      to: [...draft.to],
      cc: [...(draft.cc ?? [])],
      bcc: [...(draft.bcc ?? [])],
    },
    from: from.value,
    subjectText: subjectPlain.value,
    text: draft.text,
    replyTo,
    headers,
  } as CleanMail;

  return { ok: true, message };
}
