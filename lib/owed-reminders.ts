import { OWED_BANDS, type OwedBandKey } from "@/lib/report-owed";

/** The words for the one reminder action on the Owed to you tab. */
export const OWED_REMINDER = {
  failedTitle: "The reminder did not send.",
  remindedToday: "Reminded today",
  remindedDaysAgo: (days: number) =>
    days === 1 ? "Reminded 1 day ago" : `Reminded ${days} days ago`,
  column: "Reminder",
} as const;

export type OwedReminderTarget = {
  invoiceId: string;
  /** The day the reminder went out last, `YYYY-MM-DD`, or null. */
  lastReminderDay: string | null;
  hasEmail: boolean;
};

export type OwedReminderMap = Record<string, OwedReminderTarget>;

function dayNumber(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const at = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(at) ? at : null;
}

/**
 * "Reminded today", "Reminded 3 days ago". A reminder on a later day than
 * today reads as today, so a clock difference never prints a future line.
 */
export function reminderAgeWords(lastReminderDay: string | null, today: string): string | null {
  if (!lastReminderDay) return null;
  const from = dayNumber(lastReminderDay);
  const to = dayNumber(today);
  if (from === null || to === null) return OWED_REMINDER.remindedToday;
  const days = Math.floor((to - from) / 86_400_000);
  if (days <= 0) return OWED_REMINDER.remindedToday;
  return OWED_REMINDER.remindedDaysAgo(days);
}

/** True while the invoice's last reminder went out on the business's today. */
export function remindedToday(lastReminderDay: string | null, today: string): boolean {
  return lastReminderDay !== null && lastReminderDay >= today;
}

/**
 * The one invoice a band row reminds: its oldest due invoice. A band with many
 * invoices still sends one mail for one invoice, never a bulk send.
 */
export function bandOldestInvoice(
  band: OwedBandKey,
  invoices: ReadonlyArray<{ invoiceId: string; band: OwedBandKey; dueDate: string }>,
): string | null {
  const inBand = invoices
    .filter((invoice) => invoice.band === band)
    .sort(
      (left, right) =>
        left.dueDate.localeCompare(right.dueDate) ||
        left.invoiceId.localeCompare(right.invoiceId),
    );
  return inBand[0]?.invoiceId ?? null;
}

/** The invoice each age band reminds, only where a contact email exists. */
export function owedBandTargets(
  invoices: ReadonlyArray<{ invoiceId: string; band: OwedBandKey; dueDate: string }>,
  reminders: OwedReminderMap,
): Partial<Record<OwedBandKey, string>> {
  const reachable = invoices.filter((invoice) => reminders[invoice.invoiceId]?.hasEmail);
  const targets: Partial<Record<OwedBandKey, string>> = {};
  for (const band of OWED_BANDS) {
    const invoiceId = bandOldestInvoice(band.key, reachable);
    if (invoiceId) targets[band.key] = invoiceId;
  }
  return targets;
}
