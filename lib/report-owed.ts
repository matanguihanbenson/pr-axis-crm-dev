/**
 * The words and the band rule of the Owed to you report. No database call
 * lives here, so the page, the reader and the tests share one edge rule.
 */

export const OWED_BANDS = [
  { key: "not_due", label: "Not yet due" },
  { key: "late_1_30", label: "1 to 30 days late" },
  { key: "late_31_60", label: "31 to 60 days late" },
  { key: "late_over_60", label: "More than 60 days late" },
] as const;

export type OwedBandKey = (typeof OWED_BANDS)[number]["key"];

export const REPORT_OWED = {
  tab: "Owed to you",
  total: "Total still owed",
  late: "Late",
  averageLate: "Average days late",
  empty: "Nothing is owed right now.",
  emptyLink: "Open Invoices",
  showMore: "Show more",
  invoices: "Invoices",
  noInvoices: "No invoice",
  ageTitle: "How old the money you are owed is",
  ageNone: "None.",
  ageSum: "These four rows add up to the total above.",
  oldest: (client: string, amount: string, days: number) =>
    `Oldest: ${client}, ${amount}, ${days === 1 ? "1 day late" : `${days} days late`}.`,
  oldestNone: "No invoice is late yet.",
} as const;

/** Days late from the due date, or from the issue date when there is none. */
export function daysLateFor(anchor: string, today: string): number {
  const end = Date.parse(`${today.slice(0, 10)}T00:00:00Z`);
  const start = Date.parse(`${anchor.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(end) || Number.isNaN(start)) return 0;
  return Math.floor((end - start) / 86_400_000);
}

/**
 * One edge rule for every band: today or later is not yet due, 1 to 30 is the
 * first band, 31 to 60 is the second, and 61 or more is the last.
 */
export function owedBand(daysLate: number): OwedBandKey {
  if (!Number.isFinite(daysLate) || daysLate <= 0) return "not_due";
  if (daysLate <= 30) return "late_1_30";
  if (daysLate <= 60) return "late_31_60";
  return "late_over_60";
}

export function bandLabel(key: OwedBandKey): string {
  return OWED_BANDS.find((band) => band.key === key)?.label ?? OWED_BANDS[0].label;
}

/** The three age buckets of the Reports block, and the edges of each one. */
export const OWED_AGE_BANDS = [
  { key: "late_1_7", label: "1 to 7 days late" },
  { key: "late_8_30", label: "8 to 30 days late" },
  { key: "late_over_30", label: "More than 30 days late" },
] as const;

export type OwedAgeBandKey = (typeof OWED_AGE_BANDS)[number]["key"];

export const REPORT_OWED_AGE = {
  title: "Money owed to you by age",
  description: "Sent invoices past their due day with a balance, as of today.",
  none: "Nothing is overdue right now.",
} as const;

export function owedAgeLabel(key: OwedAgeBandKey): string {
  return OWED_AGE_BANDS.find((band) => band.key === key)?.label ?? OWED_AGE_BANDS[0].label;
}

/** The Invoices list filter that holds exactly one age bucket. */
export function owedAgeHref(key: OwedAgeBandKey): string {
  const filter =
    key === "late_1_7" ? "late-1-7" : key === "late_8_30" ? "late-8-30" : "late-over-30";
  return `/invoices?filter=${filter}`;
}

/** "The oldest is 41 days late." or "The oldest is 1 day late." */
export function owedAgeOldestWords(days: number): string {
  const whole = Math.max(0, Math.trunc(days));
  return whole === 1 ? "The oldest is 1 day late." : `The oldest is ${whole} days late.`;
}

export function daysLateWords(days: number): string {
  if (days <= 0) return "Not yet due";
  return days === 1 ? "1 day late" : `${days} days late`;
}

export function invoiceCountWords(count: number): string {
  if (count === 0) return REPORT_OWED.noInvoices;
  return count === 1 ? "1 invoice" : `${count} invoices`;
}

/** The average of the late invoices only, rounded to a whole day. */
export function averageLateDays(lateDaysTotal: number, lateCount: number): number | null {
  if (lateCount <= 0) return null;
  return Math.round(lateDaysTotal / lateCount);
}

export function averageLateWords(days: number | null): string {
  if (days === null) return "No late invoice";
  return days === 1 ? "1 day" : `${days} days`;
}
