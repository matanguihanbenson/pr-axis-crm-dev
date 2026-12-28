import { repeatCadenceWords, type InvoiceRepeatFrequency } from "@/lib/invoice-repeats";
import { formatMoney } from "@/lib/utils/money";

/** What comes in every month, from the repeats that really send on their own. */
export const RECURRING = {
  title: "Repeat invoices",
  description: "Everything set to repeat, and the money that arrives every month without a press.",
  empty: "No invoice repeats yet.",
  noMoney: "Your role does not show money, so repeats stay hidden.",
  columns: {
    client: "Client",
    what: "What it is for",
    amount: "Amount",
    cadence: "How often",
    next: "Next send",
  },
  noClient: "No client",
  noNote: "No note",
  paused: "Paused",
  stopped: "Stopped",
  draft: "A draft each time",
  clientArchived: "Client archived",
  countsFrom: (count: number) => `From ${count} invoice${count === 1 ? "" : "s"}.`,
  monthlyLine: (amountWords: string) => `${amountWords} comes in every month.`,
  notMonthly: "Not monthly money",
} as const;

export type RecurringMoneyLine = {
  currency: string;
  amountCents: number;
  count: number;
  amountWords: string;
  countWords: string;
};

export type RecurringSummary = {
  lines: RecurringMoneyLine[];
  empty: string;
};

export type RepeatForSummary = {
  id: string;
  currency: string;
  frequency: InvoiceRepeatFrequency;
  intervalWeeks?: number;
  state: string;
  mode: string;
  copiesMade: number;
  endsAfter: number | null;
  contactId: string | null;
  companyId: string | null;
  totalCents: number;
};

/** A repeat counts as money in only when it sends itself, still, on a monthly day. */
export function repeatWillSend(
  repeat: RepeatForSummary,
  archivedIds: ReadonlySet<string>,
): boolean {
  if (repeat.state !== "active" || repeat.mode !== "send") return false;
  if (repeat.endsAfter !== null && repeat.copiesMade >= repeat.endsAfter) return false;
  if (repeat.contactId && archivedIds.has(repeat.contactId)) return false;
  if (repeat.companyId && archivedIds.has(repeat.companyId)) return false;
  return true;
}

/**
 * One line per currency over the repeats that fall every month and will send.
 * A weekly, quarterly or yearly repeat is listed on the page but never added here.
 */
export function recurringSummary(
  repeats: ReadonlyArray<RepeatForSummary>,
  archivedIds: ReadonlySet<string>,
): RecurringSummary {
  const byCurrency = new Map<string, { amountCents: number; count: number }>();
  for (const repeat of repeats) {
    if (repeat.frequency !== "monthly") continue;
    if (!repeatWillSend(repeat, archivedIds)) continue;
    const currency = (repeat.currency || "").trim().toUpperCase();
    if (!currency) continue;
    const amount = Math.round(repeat.totalCents);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const seen = byCurrency.get(currency) ?? { amountCents: 0, count: 0 };
    byCurrency.set(currency, { amountCents: seen.amountCents + amount, count: seen.count + 1 });
  }
  const lines = [...byCurrency.entries()]
    .sort((left, right) => right[1].amountCents - left[1].amountCents)
    .map(([currency, entry]) => ({
      currency,
      amountCents: entry.amountCents,
      count: entry.count,
      amountWords: formatMoney(entry.amountCents / 100, currency),
      countWords: RECURRING.countsFrom(entry.count),
    }));
  return { lines, empty: RECURRING.countsFrom(0) };
}

/** "Every month", "Every 3 months", with a plain word when it will not send. */
export function repeatPeriodWords(repeat: RepeatForSummary, isArchived: boolean): string {
  const cadence = repeatCadenceWords(repeat.frequency, repeat.intervalWeeks ?? 1);
  const flags: string[] = [cadence];
  if (repeat.state === "paused") flags.push(RECURRING.paused);
  if (repeat.state === "stopped") flags.push(RECURRING.stopped);
  else if (repeat.state === "active" && repeat.mode !== "send") flags.push(RECURRING.draft);
  if (isArchived) flags.push(RECURRING.clientArchived);
  return flags.join(" · ");
}
