/**
 * The one way a stored mail body becomes display text. The body is already
 * plain text, and this keeps it plain: no markup is parsed, so no remote image,
 * script or iframe can reach a screen. Control characters are dropped because
 * they can reorder or hide text.
 */
export type RenderedMailText = {
  text: string;
  truncated: boolean;
};

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
export const MAIL_TEXT_LIMIT = 20_000;

export function renderMailText(
  body: string,
  limit: number = MAIL_TEXT_LIMIT,
): RenderedMailText {
  const safeLimit = Math.max(0, Math.trunc(limit));
  const normalised = body
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (normalised.length <= safeLimit) {
    return { text: normalised, truncated: false };
  }

  let end = safeLimit;
  const last = normalised.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;

  return { text: normalised.slice(0, end), truncated: true };
}
