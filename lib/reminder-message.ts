/**
 * The plain words of a reminder Ana can paste into a chat. Nothing is sent and
 * nothing is recorded. It names the client, the record, the amount, the wait and
 * the business, and it carries no link and no signature block.
 */

export const REMINDER_MESSAGE = {
  press: "Copy a reminder message",
  copied: "Reminder message copied",
  copiedDetail: "Paste it into your chat with the client.",
  failed: "The browser did not let the app use the clipboard. Allow clipboard access and try again.",
} as const;

export type ReminderMessageKind = "invoice" | "quote";

function daysWords(days: number): string {
  const whole = Math.max(0, Math.trunc(days));
  return whole === 1 ? "1 day" : `${whole} days`;
}

export function reminderMessage(input: {
  kind: ReminderMessageKind;
  clientName: string | null;
  number: string;
  amountWords: string;
  days: number;
  businessName: string;
}): string {
  const first = (input.clientName ?? "").trim().split(/\s+/)[0] || "there";
  const record = input.kind === "invoice" ? "invoice" : "quote";
  const wait =
    input.kind === "invoice"
      ? Math.max(0, Math.trunc(input.days)) === 0
        ? "It is due today."
        : `It is ${daysWords(input.days)} late.`
      : Math.max(0, Math.trunc(input.days)) === 0
        ? "It was sent today."
        : `It has been waiting ${daysWords(input.days)}.`;
  return [
    `Hi ${first},`,
    "",
    `This is ${input.businessName} about ${record} ${input.number} for ${input.amountWords}. ${wait}`,
    "",
    "Please reply when you can.",
    "",
    "Thank you.",
  ].join("\n");
}
