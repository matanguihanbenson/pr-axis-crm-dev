/**
 * The customer-facing client link words. The clipboard step itself lives in
 * `lib/clipboard.ts`, so the app has one of them.
 */

import { copyText, type ClipboardWriter } from "@/lib/clipboard";

export const QUOTE_CLIENT_LINK = {
  press: "Copy client link",
  copied: "Link copied",
  failed: "The link could not be copied.",
} as const;

export function copyLinkText(value: string, clipboard?: ClipboardWriter): Promise<boolean> {
  return copyText(value, clipboard);
}
