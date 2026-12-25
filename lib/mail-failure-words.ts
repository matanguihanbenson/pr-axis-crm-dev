/**
 * The one plain sentence a send failure shows the owner. The shared mail
 * sender already turns its refusals into user-safe copy; this module picks the
 * sentence for a quote or a reminder and never passes a provider string on.
 */

import { userMessage } from "@/lib/errors";

export const MAIL_FAILURE_WORDS = {
  paused: "Email sending is paused. Turn it back on, then send again.",
  limit:
    "This business has reached its sending limit for today. Nothing was sent. Raise the plan in Settings, Plan.",
  sender: "The sender address is not set. Ask pr-axis to set it, then send again.",
  limitConfig:
    "We could not check the sending limit, so nothing was sent. Ask pr-axis to set the mail limits.",
  refused:
    "The mail service refused this message. Nothing was sent. Try again in a minute, then ask pr-axis to check it.",
  unknown:
    "The email did not send. Nothing was sent and nothing changed. Try again in a minute, then ask pr-axis.",
} as const;

const PAUSED = userMessage("CRM_MAIL_PAUSED");
const LIMIT = userMessage("CRM_MAIL_OVER_PLAN");
const REFUSED = userMessage("CRM_MAIL_SEND_FAILED");
const LIMIT_CONFIG = userMessage("CRM_MAIL_LIMIT_FAILED");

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
  if (text === LIMIT_CONFIG) return MAIL_FAILURE_WORDS.limitConfig;
  return MAIL_FAILURE_WORDS.unknown;
}
