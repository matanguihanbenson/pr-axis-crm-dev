/**
 * The customer-facing client link words and the clipboard step. The copy
 * outcome is a value, so a browser refusal reads as a plain failure, never a
 * thrown error.
 */

export const QUOTE_CLIENT_LINK = {
  press: "Copy client link",
  copied: "Link copied",
  failed: "The link could not be copied.",
} as const;

type ClipboardWriter = {
  writeText: (text: string) => Promise<void>;
};

export async function copyLinkText(
  value: string,
  clipboard?: ClipboardWriter,
): Promise<boolean> {
  try {
    const target =
      clipboard ?? (typeof navigator !== "undefined" ? navigator.clipboard : undefined);
    if (!target) return false;
    await target.writeText(value);
    return true;
  } catch {
    return false;
  }
}
