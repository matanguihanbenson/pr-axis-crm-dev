/**
 * The one plain sentence a send failure shows the owner. The shared mail
 * sender already turns its refusals into user-safe copy; this module picks the
 * sentence for a quote or a reminder and never passes a provider string on.
 */

import { userMessage } from "@/lib/errors";
import { QUOTE_SEND } from "@/lib/quotes-words";

export const MAIL_FAILURE_WORDS = {
  paused: "Email sending is paused. Turn it back on, then send again.",
  limit:
    "This business has reached its sending limit. Nothing was sent. Raise the plan to send more.",
  sender: "The sender address is not set. Ask pr-axis to set it, then send again.",
  refused: "The mail service refused this message. Try again in a minute.",
  unknown: "The message did not send. Try again in a minute.",
} as const;

const PAUSED = userMessage("CRM_MAIL_PAUSED");
const LIMIT = userMessage("CRM_MAIL_OVER_PLAN");
const REFUSED = userMessage("CRM_MAIL_SEND_FAILED");

/**
 * The sender refusal comes before any mail is built, so it has no message of
 * its own. A blank sender is that case.
 */
export function senderFailureLine(from: string): string | null {
  return from.trim() ? null : MAIL_FAILURE_WORDS.sender;
}

/**
 * The shared sender names paused, over-plan and provider refusals with its own
 * plain sentences. This reads that sentence and returns the one the quote or
 * the reminder shows, so no raw provider text reaches a screen.
 */
export function mailFailureLine(message: string | null | undefined): string {
  const text = (message ?? "").trim();
  if (!text) return MAIL_FAILURE_WORDS.unknown;
  if (text === PAUSED) return MAIL_FAILURE_WORDS.paused;
  if (text === LIMIT) return MAIL_FAILURE_WORDS.limit;
  if (text === REFUSED) return MAIL_FAILURE_WORDS.refused;
  return QUOTE_SEND.failed;
}
