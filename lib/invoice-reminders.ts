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
  send: "Send a reminder",
  sending: "Sending",
  sendingToast: "Sending the reminder...",
  sent: "Reminder sent",
  sentDetail: "The customer has the invoice link again.",
  failed: "The reminder was not sent. Try again.",
  alreadyToday: "A reminder for this invoice is already set for today.",
  notOverdue: "Only a sent invoice past its due day with money owed can be reminded.",
  paid: "This invoice is paid. It cannot be reminded.",
  draft: "This invoice is a draft. Send it before reminding the customer.",
  void: "This invoice is void. It cannot be reminded.",
  noMoney: "This invoice has no money owed. It cannot be reminded.",
  noEmail: "This customer has no email address. Add one before you send a reminder.",
  notFound: "That invoice is not in this business.",
  paused: "This business is paused. No reminder was sent.",
  offboarded: "This business is offboarded. No reminder was sent.",
  inactive: "This business is not active. No reminder was sent.",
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
  lastSent: (when: string) => `Last reminder went out ${when}.`,
} as const;

export function isInvoiceReminderMode(value: string): value is InvoiceReminderMode {
  return (INVOICE_REMINDER_MODES as readonly string[]).includes(value);
}

export function reminderLogWords(sentAtWords: string, toEmail: string): string {
  return `Reminder sent ${sentAtWords} to ${toEmail}.`;
}
