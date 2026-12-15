import { randomBytes } from "node:crypto";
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
  /** The HTML alternative, or null for a plain letter. */
  readonly html: string | null;
  readonly replyTo: string | null;
  readonly headers: Readonly<Record<string, string>>;
  /** Empty for a plain letter; one PDF for an invoice mail. */
  readonly attachments: readonly CleanAttachment[];
};

export type OutboundAttachment = {
  filename: string;
  contentType: string;
  content: Uint8Array;
};

export type CleanAttachment = {
  readonly filename: string;
  readonly contentType: string;
  readonly content: Uint8Array;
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
  | "date"
  | "attachment";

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
  /** The HTML alternative. The plain text is always sent with it. */
  html?: string;
  /** A mailbox we control, so the answer comes back through the token check. */
  replyTo?: string;
  date?: Date;
  /** Marks a forward so an automatic reply does not start a mail loop. */
  autoSubmitted?: boolean;
  /** Files to attach as base64 MIME parts. Plain mail leaves this out. */
  attachments?: OutboundAttachment[];
};

const RECIPIENT_LIMIT = 50;
const ATTACHMENT_LIMIT = 10;
const ATTACHMENT_TOTAL_BYTES = 20 * 1024 * 1024;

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

const checkAttachments = (
  list: unknown,
): { ok: true; value: CleanAttachment[] } | { ok: false; reason: "attachment" } => {
  if (list === undefined) return { ok: true, value: [] };
  if (!Array.isArray(list) || list.length > ATTACHMENT_LIMIT) {
    return { ok: false, reason: "attachment" };
  }
  const values: CleanAttachment[] = [];
  let totalBytes = 0;
  for (const item of list) {
    if (!item || typeof item !== "object") return { ok: false, reason: "attachment" };
    const candidate = item as Record<string, unknown>;
    const filename = candidate.filename;
    const contentType = candidate.contentType;
    const content = candidate.content;
    if (
      typeof filename !== "string" ||
      filename.length === 0 ||
      filename.length > 180 ||
      filename !== filename.trim() ||
      !/^[\x20-\x7e]+$/.test(filename) ||
      /["\\/]/.test(filename)
    ) {
      return { ok: false, reason: "attachment" };
    }
    if (
      typeof contentType !== "string" ||
      contentType.length > 100 ||
      !/^[\w.+-]+\/[\w.+-]+$/.test(contentType)
    ) {
      return { ok: false, reason: "attachment" };
    }
    if (!(content instanceof Uint8Array) || content.byteLength === 0) {
      return { ok: false, reason: "attachment" };
    }
    totalBytes += content.byteLength;
    if (totalBytes > ATTACHMENT_TOTAL_BYTES) return { ok: false, reason: "attachment" };
    values.push({
      filename,
      contentType,
      content: Uint8Array.from(content),
    });
  }
  return { ok: true, value: values };
};

function base64Lines(content: Uint8Array): string {
  const encoded = Buffer.from(content).toString("base64");
  const lines: string[] = [];
  for (let index = 0; index < encoded.length; index += 76) {
    lines.push(encoded.slice(index, index + 76));
  }
  return lines.join("\r\n");
}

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

  const html = draft.html === undefined ? null : normalizeText(draft.html);
  if (draft.html !== undefined && (html === null || html.trim() === "")) {
    return { ok: false, reason: "body" };
  }

  const attachments = checkAttachments(draft.attachments);
  if (!attachments.ok) return attachments;

  const date = draft.date ?? new Date();
  if (Number.isNaN(date.getTime())) return { ok: false, reason: "date" };

  const headers: Record<string, string> = draft.autoSubmitted
    ? { "Auto-Submitted": "auto-forwarded" }
    : {};
  const common = [
    `From: ${from.value}`,
    `To: ${to.value.join(", ")}`,
    ...(cc.value.length > 0 ? [`Cc: ${cc.value.join(", ")}`] : []),
    ...(bcc.value.length > 0 ? [`Bcc: ${bcc.value.join(", ")}`] : []),
    `Subject: ${subject.value}`,
    ...(replyTo === null ? [] : [`Reply-To: ${replyTo}`]),
    `Date: ${date.toUTCString()}`,
    ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`),
    "MIME-Version: 1.0",
  ];

  let raw: string;
  if (attachments.value.length === 0 && html === null) {
    const lines = [
      ...common,
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: 8bit",
    ];
    raw = `${lines.join("\r\n")}\r\n\r\n${body}`;
  } else if (attachments.value.length === 0) {
    const boundary = `pr-axis-${randomBytes(12).toString("hex")}`;
    const parts = [
      `--${boundary}`,
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      body,
      `--${boundary}`,
      "Content-Type: text/html; charset=utf-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      html,
      `--${boundary}--`,
      "",
    ];
    raw = `${[...common, `Content-Type: multipart/alternative; boundary="${boundary}"`].join("\r\n")}\r\n\r\n${parts.join("\r\n")}`;
  } else if (html === null) {
    const boundary = `pr-axis-${randomBytes(12).toString("hex")}`;
    const parts = [
      `--${boundary}`,
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      body,
      ...attachments.value.flatMap((attachment) => [
        `--${boundary}`,
        `Content-Type: ${attachment.contentType}; name="${attachment.filename}"`,
        `Content-Disposition: attachment; filename="${attachment.filename}"`,
        "Content-Transfer-Encoding: base64",
        "",
        base64Lines(attachment.content),
      ]),
      `--${boundary}--`,
      "",
    ];
    raw = `${[...common, `Content-Type: multipart/mixed; boundary="${boundary}"`].join("\r\n")}\r\n\r\n${parts.join("\r\n")}`;
  } else {
    const alternativeBoundary = `pr-axis-${randomBytes(12).toString("hex")}`;
    const mixedBoundary = `pr-axis-${randomBytes(12).toString("hex")}`;
    const alternative = [
      `--${alternativeBoundary}`,
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      body,
      `--${alternativeBoundary}`,
      "Content-Type: text/html; charset=utf-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      html,
      `--${alternativeBoundary}--`,
      "",
    ].join("\r\n");
    const parts = [
      `--${mixedBoundary}`,
      `Content-Type: multipart/alternative; boundary="${alternativeBoundary}"`,
      "",
      alternative,
      ...attachments.value.flatMap((attachment) => [
        `--${mixedBoundary}`,
        `Content-Type: ${attachment.contentType}; name="${attachment.filename}"`,
        `Content-Disposition: attachment; filename="${attachment.filename}"`,
        "Content-Transfer-Encoding: base64",
        "",
        base64Lines(attachment.content),
      ]),
      `--${mixedBoundary}--`,
      "",
    ];
    raw = `${[...common, `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`].join("\r\n")}\r\n\r\n${parts.join("\r\n")}`;
  }

  const message: CleanMail = {
    raw,
    envelope: {
      from: draft.from.address,
      to: [...draft.to],
      cc: [...(draft.cc ?? [])],
      bcc: [...(draft.bcc ?? [])],
    },
    from: from.value,
    subjectText: subjectPlain.value,
    text: draft.text,
    html,
    replyTo,
    headers,
    attachments: attachments.value,
  } as unknown as CleanMail;

  return { ok: true, message };
}
