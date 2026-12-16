import { userMessage } from "@/lib/errors";
import { replyTokenFromAddress } from "./address";
import { FORWARD_ADDRESS_REFUSAL } from "./forward";

/**
 * The words the held-messages screen uses. A hold reason is a sentence a
 * person can read, never the setting key the inbound route stored.
 */
export const HELD_MAIL_PAGE_SIZE = 25;

export const HELD_COPY = {
  pageTitle: "Held messages",
  pageDescription:
    "Messages we received for your business but did not forward yet. Read one, release it, or delete it.",
  waiting: "Waiting",
  handled: "Handled",
  sending: "Sending",
  release: "Release",
  delete: "Delete",
  released: "Released",
  deleted: "Deleted",
  releasedConfirm: "Released",
  messageLabel: "Message",
  noBody: "This message has no body text.",
  releaseConfirmPrefix: "Release this message to ",
  deleteConfirm: "Delete this message? It will not be sent.",
  releaseDescription: "The message will be sent now.",
  deleteDescription: "This cannot be undone.",
  bulkReleaseDescription: "The selected messages will be sent now.",
  bulkDeleteDescription: "The selected messages will not be sent. This cannot be undone.",
  alreadyDeleted: "This message was already deleted.",
  alreadyGone: "This message has already gone.",
  alreadySending: "This message is going out. Wait a moment, then look again.",
  deleteWhileSending: "This message is going out and cannot be deleted.",
  sendingHint: "This message is going out now. It cannot be deleted while it is sending.",
  memberReadOnly: "Only the owner can release messages.",
  emptyWaitingTitle: "No messages are held for review.",
  emptyWaitingDescription:
    "A message appears here if the mail service has to hold it.",
  emptyHandledTitle: "No messages have been handled yet",
  emptyHandledDescription:
    "A message you release or delete appears here.",
} as const;

const HELD_REASON_TEXT: Record<string, string> = {
  mail_inbound_tenant_day:
    "This business reached its incoming mail limit for today, so the message was held.",
  mail_inbound_sender_day:
    "This sender reached the daily limit for this business, so the message was held.",
  mail_inbound_global_day:
    "The mail service reached its daily incoming limit, so the message was held.",
  config: "A mail setting is missing, so the message was held.",
  store: "The mail service could not check its incoming limit, so the message was held.",
  provider: "The mail service did not accept this message on the last try, so it was held again.",
};

const HELD_REASON_FALLBACK = "The mail service held this message and did not forward it.";

/** One plain sentence for each reason a held row can carry. */
export function heldReasonText(reason: string | null | undefined): string {
  if (!reason) return HELD_REASON_FALLBACK;
  return HELD_REASON_TEXT[reason] ?? HELD_REASON_FALLBACK;
}

export type HeldMailKind = "incoming" | "reply";

export function heldMailKind(address: string): HeldMailKind {
  return replyTokenFromAddress(address).isReply ? "reply" : "incoming";
}

export function heldKindLabel(address: string): string {
  return heldMailKind(address) === "reply" ? "Reply" : "Incoming email";
}

/** "12 Dec", the day form the summary sentence uses. */
export function heldDayText(iso: string, timeZone = "UTC"): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone,
  }).format(new Date(iso));
}

/** "12 Dec 2026, 14:05", the date and time shown on a list row. */
export function heldDateTimeText(iso: string, timeZone = "UTC"): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(iso));
}

/** One summary line in words, with no setting key or mail term inside. */
export function heldSummary(count: number, oldestHeldAt: string | null, timeZone = "UTC"): string {
  if (count <= 0 || !oldestHeldAt) return "No messages are held for review.";
  const subject = count === 1 ? "1 message is" : `${count} messages are`;
  return `${subject} held for review. The oldest was held on ${heldDayText(oldestHeldAt, timeZone)}.`;
}

export function releaseConfirmText(recipientLabel: string): string {
  return `${HELD_COPY.releaseConfirmPrefix}${recipientLabel}?`;
}

export function bulkActionLabel(action: "release" | "delete", count: number): string {
  const noun = count === 1 ? "message" : "messages";
  return `${action === "release" ? HELD_COPY.release : HELD_COPY.delete} ${count} ${noun}`;
}

export function bulkReleaseConfirmText(count: number): string {
  const noun = count === 1 ? "message" : "messages";
  return `${HELD_COPY.release} ${count} ${noun}?`;
}

export function bulkDeleteConfirmText(count: number): string {
  if (count === 1) return HELD_COPY.deleteConfirm;
  return `${HELD_COPY.delete} ${count} messages? They will not be sent.`;
}

/** What a failed release says, in plain words and with the reason. */
export function heldReleaseFailureText(reason: string, detail?: string | null): string {
  switch (reason) {
    case "no_forward_address":
      return "This message was not sent because the business has no alert email address. Add an alert email in Settings, then try again.";
    case "sender_not_set":
      return "This message was not sent because the sender address is not set up. Contact pr-axis.";
    case "tenant_read_failed":
      return "This message was not sent because the business settings could not be read. Try again in a minute.";
    case "not_forwarded":
      return "This message was not sent because it did not pass the earlier mail checks.";
    case "address_not_allowed":
      return FORWARD_ADDRESS_REFUSAL;
    case "cap":
      return detail?.trim() || userMessage("CRM_MAIL_OVER_PLAN");
    case "paused":
      return detail?.trim() || userMessage("CRM_MAIL_PAUSED");
    case "provider":
      return "The mail service did not accept the message. It was not sent. Try again in a minute.";
    case "config":
      return "The mail service is not set up correctly, so the message was not sent. Contact pr-axis.";
    case "build":
      return "The message could not be prepared for sending. Contact pr-axis.";
    case "store":
      return "The mail service could not record the send, so the message was not sent. Try again in a minute.";
    case "in_flight":
      return "This message is already being sent. Wait a moment, then look again.";
    case "token":
      return "The reply address could not be checked, so the message was not sent.";
    default:
      return "The message did not send. Try again in a minute.";
  }
}
