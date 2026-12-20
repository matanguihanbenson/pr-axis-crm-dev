import { z } from "zod";

export const EMAIL_SENDER_NAME_MAX = 120;
export const EMAIL_REPLY_TO_MAX = 254;
export const EMAIL_SIGNATURE_MAX = 2000;

export const EMAIL_IDENTITY_COPY = {
  invalidReplyTo: "That does not look like an email address.",
  staffOnly: "Only the owner can change email settings.",
  saveFailed: "The email settings were not saved.",
  saving: "Saving the email settings...",
} as const;

const REPLY_TO_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const emailIdentitySchema = z.object({
  senderName: z.string().trim().max(EMAIL_SENDER_NAME_MAX),
  replyTo: z
    .string()
    .trim()
    .max(EMAIL_REPLY_TO_MAX)
    .refine(
      (value) => value === "" || REPLY_TO_PATTERN.test(value),
      EMAIL_IDENTITY_COPY.invalidReplyTo,
    ),
  signature: z.string().max(EMAIL_SIGNATURE_MAX),
});

export type EmailIdentityInput = z.infer<typeof emailIdentitySchema>;

/** The stored sender name, or the business name when the owner left it empty. */
export function senderNameOrDefault(
  senderName: string | null | undefined,
  businessName: string,
): string {
  return senderName?.trim() || businessName.trim();
}

/** The preview of the From line, the same shape the mail app shows. */
export function fromLinePreview(name: string, address: string): string {
  return `${name} <${address}>`;
}

/** Appends the signature to a plain text body, never doubling the blank line. */
export function addSignatureToText(text: string, signature: string | null | undefined): string {
  const foot = signature?.trim();
  if (!foot) return text;
  return `${text.replace(/\s+$/, "")}\n\n${foot}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Appends the signature to the HTML alternative, as plain lines. */
export function addSignatureToHtml(html: string, signature: string | null | undefined): string {
  const foot = signature?.trim();
  if (!foot) return html;
  const rows = escapeHtml(foot).replace(/\n/g, "<br>");
  const block = `<div style="margin-top:24px;font-size:14px;line-height:20px;">${rows}</div>`;
  const close = html.lastIndexOf("</body>");
  return close === -1 ? `${html}${block}` : `${html.slice(0, close)}${block}${html.slice(close)}`;
}
