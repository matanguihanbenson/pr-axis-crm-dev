export const INVOICE_REMINDER_MODES = ["off", "remind", "auto_3_days"] as const;

export type InvoiceReminderMode = (typeof INVOICE_REMINDER_MODES)[number];

export const INVOICE_REMINDER_MODE_LABEL: Record<InvoiceReminderMode, string> = {
  off: "Off",
  remind: "Remind me to send a nudge",
  auto_3_days: "Send one reminder 3 days after the due day",
};

export const INVOICE_REMINDER_MODE_OPTIONS = INVOICE_REMINDER_MODES.map((value) => ({
  value,
  label: INVOICE_REMINDER_MODE_LABEL[value],
}));

export const INVOICE_REMINDER = {
  logTitle: "Reminders",
  empty: "No reminder has been sent yet.",
  send: "Send a reminder now",
  press: "Send a reminder",
  sending: "Sending",
  sendingToast: "Sending the reminder...",
  sent: "Reminder sent",
  sentDetail: "The customer has the invoice link again.",
  sentTo: (email: string) => `Reminder sent to ${email}.`,
  failed: "The reminder was not sent. Try again.",
  alreadyToday:
    "You just sent a reminder. Wait a few minutes before sending another.",
  tooSoon: "You just sent a reminder. Wait a few minutes before sending another.",
  notOverdue: "Only a sent invoice past its due day with money owed can be reminded.",
  paid: "This invoice is paid. It cannot be reminded.",
  draft: "This invoice is a draft. Send it before reminding the customer.",
  void: "This invoice is void. It cannot be reminded.",
  noMoney: "This invoice has no money owed. It cannot be reminded.",
  noEmail: "This client has no email address. Add one first.",
  mailPaused: "Mail is paused right now. No reminder was sent.",
  providerRefused: "The mail provider refused the reminder. No reminder was sent.",
  bounced: "This client is marked as bounced. No reminder was sent.",
  unsubscribed: "This client is unsubscribed. No reminder was sent.",
  notFound: "That invoice is not in this business.",
  paused: "This business is paused. No reminder was sent.",
  offboarded: "This business is offboarded. No reminder was sent.",
  inactive: "This business is not active. No reminder was sent.",
  confirm: (owedWords: string, email: string) =>
    `Send a reminder for ${owedWords} to ${email}?`,
  openContact: "Open contact",
  historyLimit: 3,
  stageManual: "Sent by hand",
  stageAutomatic: "Sent by automatic schedule",
  settingTitle: "Automatic reminders",
  settingDescription:
    "Off by default. A reminder uses the same invoice link and counts as email use.",
  settingLabel: "When an invoice is late",
  save: "Save reminder setting",
  saving: "Saving",
  saved: "Reminder setting saved",
  savedDetail: "The reminder setting is on for this business.",
  settingFailed: "The reminder setting was not saved. Try again.",
  remindLine: (count: number) =>
    `${count} late ${count === 1 ? "invoice needs" : "invoices need"} a nudge from you.`,
  sentCount: (count: number) =>
    `${count} ${count === 1 ? "reminder was" : "reminders were"} sent.`,
  lastSent: (when: string) => `Last reminder: ${when}.`,
} as const;

export const INVOICE_REMINDER_HISTORY_LIMIT: number = INVOICE_REMINDER.historyLimit;

export function isInvoiceReminderMode(value: string): value is InvoiceReminderMode {
  return (INVOICE_REMINDER_MODES as readonly string[]).includes(value);
}

export function reminderLogWords(sentAtWords: string, toEmail: string): string {
  return `Reminder sent ${sentAtWords} to ${toEmail}.`;
}

/** The one confirm question, built from what is still owed rather than the total. */
export function reminderConfirmText(owedWords: string, email: string): string {
  return INVOICE_REMINDER.confirm(owedWords, email);
}

export function reminderStageWords(stage: "manual" | "auto_3_days"): string {
  return stage === "manual"
    ? INVOICE_REMINDER.stageManual
    : INVOICE_REMINDER.stageAutomatic;
}

export type InvoiceReminderHistoryRow = {
  id: string;
  stage: "manual" | "auto_3_days";
  sentAt: string;
};

/** The newest reminders for the small history, three by default. */
export function reminderHistoryRows<T extends InvoiceReminderHistoryRow>(
  reminders: readonly T[],
  limit: number = INVOICE_REMINDER_HISTORY_LIMIT,
): Array<T & { stageWords: string }> {
  const safeLimit = Math.max(1, Math.trunc(Number.isFinite(limit) ? limit : 3));
  return reminders
    .slice()
    .sort((left, right) => {
      const rightAt = Date.parse(right.sentAt);
      const leftAt = Date.parse(left.sentAt);
      const rightSafe = Number.isNaN(rightAt) ? 0 : rightAt;
      const leftSafe = Number.isNaN(leftAt) ? 0 : leftAt;
      return rightSafe - leftSafe || right.id.localeCompare(left.id);
    })
    .slice(0, safeLimit)
    .map((reminder) => ({
      ...reminder,
      stageWords: reminderStageWords(reminder.stage),
    }));
}

type ReminderRecencyRow = {
  stage?: string | null;
  status?: string | null;
  sent_at?: string | null;
  sentAt?: string | null;
  created_at?: string | null;
  createdAt?: string | null;
};

export const INVOICE_REMINDER_WINDOW_MS = 10 * 60 * 1000;

/**
 * True when a reminder for the invoice is still inside its ten-minute window.
 * An automatic reminder counts: the customer must not get two mails a minute
 * apart because the owner also pressed send.
 */
export function hasRecentManualReminder(
  rows: readonly ReminderRecencyRow[],
  now: Date | string | number = new Date(),
  windowMs = INVOICE_REMINDER_WINDOW_MS,
): boolean {
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (Number.isNaN(nowMs)) return false;
  const window = Math.max(0, windowMs);
  for (const row of rows) {
    if (row.status && row.status !== "sent" && row.status !== "queued") continue;
    const stamp = row.sent_at ?? row.sentAt ?? row.created_at ?? row.createdAt;
    if (!stamp) continue;
    const at = Date.parse(stamp);
    if (Number.isNaN(at)) continue;
    if (nowMs - at < window) return true;
  }
  return false;
}

export type ContactReminderCheck = {
  email?: string | null;
  tags?: readonly string[] | null;
  bounced?: boolean;
  unsubscribed?: boolean;
};

/** A plain refusal for a contact who cannot get an invoice reminder. */
export function contactReminderRefusal(input: ContactReminderCheck): string | null {
  const email = (input.email ?? "").trim();
  if (!email) return INVOICE_REMINDER.noEmail;
  const tags = (input.tags ?? [])
    .filter((tag): tag is string => typeof tag === "string")
    .map((tag) => tag.trim().toLowerCase().replace(/[\s-]+/g, "_"));
  if (
    input.unsubscribed ||
    tags.some((tag) =>
      ["unsubscribed", "unsubscribe", "email_unsubscribed", "opt_out", "opted_out", "do_not_email"].includes(
        tag,
      ),
    )
  ) {
    return INVOICE_REMINDER.unsubscribed;
  }
  if (
    input.bounced ||
    tags.some((tag) => ["bounced", "bounce", "email_bounced", "hard_bounce", "hard_bounced"].includes(tag))
  ) {
    return INVOICE_REMINDER.bounced;
  }
  return null;
}
