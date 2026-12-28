import { businessDayStartIso, nextBusinessDay } from "@/lib/money-month";
import { hourValueWords } from "@/lib/report-time-clients";
import { sourceLabel } from "@/lib/utils/format";
import { monthPageMoney } from "@/lib/month-page";

/** The year page: one A4 sheet for the whole year, in the month page's shape. */
export const YEAR_PAGE = {
  title: "Your year on one page",
  description: "One A4 page with the year's money, busiest month, top clients and biggest spending.",
  yearLabel: "Year",
  lastYear: "Show last year",
  thisYear: "Show this year",
  download: "Download the year",
  failed: "The page could not be made.",
  received: "Money received",
  refunded: "Money refunded",
  spent: "Money spent",
  kept: "What you kept",
  tax: "Set aside for tax",
  busiest: "Busiest month",
  clients: "Top clients by money received",
  noClients: "No money received this year.",
  category: "Biggest expense category",
  owed: "Still owed at the end of the year",
  leadsWon: "Leads won",
  bestSource: "Best lead source",
  noName: "No client",
  nothing: (year: string) => `No money received in ${year}.`,
  noSpending: (year: string) => `No money spent in ${year}.`,
  noBusiest: "No money received, so no busiest month.",
  noCategory: "No expenses recorded, so no biggest category.",
  noLeads: "No leads won.",
} as const;

export const YEAR_PAGE_COUNT = 2;

const MONTH_LABELS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export type YearPageYear = { key: string; label: string; from: string; to: string };

/** This year and the year before it, newest first. */
export function yearPageYears(today: string): YearPageYear[] {
  const year = Number(today.slice(0, 4));
  if (!Number.isFinite(year) || year < 1) return [];
  return Array.from({ length: YEAR_PAGE_COUNT }, (_, index) => {
    const value = String(year - index);
    return { key: value, label: value, from: `${value}-01-01`, to: `${value}-12-31` };
  });
}

export function parseYearPageYear(value: string | null | undefined, today: string): YearPageYear {
  const years = yearPageYears(today);
  const found = years.find((year) => year.key === value);
  return found ?? years[0] ?? { key: today.slice(0, 4), label: today.slice(0, 4), from: today, to: today };
}

export function yearPageInstants(
  year: YearPageYear,
  timeZone: string,
): { startIso: string; endIso: string } {
  return {
    startIso: businessDayStartIso(year.from, timeZone),
    endIso: businessDayStartIso(nextBusinessDay(year.to), timeZone),
  };
}

export type YearPageClient = { name: string; cents: number };

export type YearPageFacts = {
  businessName: string;
  yearLabel: string;
  currency: string | null;
  receivedCents: number;
  /** Money that came back this year, on its refund day. */
  refundedCents: number;
  spentCents: number;
  leftCents: number;
  taxPercent: number | null;
  taxCents: number | null;
  busiest: { month: string; cents: number } | null;
  clients: YearPageClient[];
  biggestCategory: { label: string; cents: number } | null;
  owedCents: number;
  leadsWon: number;
  bestSource: { label: string; won: number } | null;
  madeOn: string;
};

function whole(value: unknown): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
}

function sameCurrency(value: string | null | undefined, currency: string | null): boolean {
  if (!currency) return false;
  return (value ?? "").toUpperCase() === currency.toUpperCase();
}

export type YearPagePaymentRow = {
  paidOn: string;
  amountCents: number | string;
  currency: string | null;
  state: string;
  contactId: string | null;
  contactName: string | null;
};

export type YearPageExpenseRow = {
  spentOn: string;
  amountCents: number | string;
  currency: string | null;
  category: string | null;
};

export type YearPageLeadRow = { source: string | null; wonAt: string | null };

/**
 * The year's figures, from reads the caller already holds. A year with nothing
 * recorded still gives every line, so the page never prints an empty sheet.
 */
export function buildYearPageFacts(input: {
  businessName: string;
  yearLabel: string;
  currency: string | null;
  refundedCents: number;
  payments: ReadonlyArray<YearPagePaymentRow>;
  expenses: ReadonlyArray<YearPageExpenseRow>;
  owedCents: number | string;
  leads: ReadonlyArray<YearPageLeadRow>;
  taxPercent: number | null;
  madeOn: string;
  categoryLabel: (key: string) => string;
}): YearPageFacts {
  const currency = input.currency;
  const sentOrPaid = new Set(["sent", "paid"]);
  const byMonth = new Array<number>(12).fill(0);
  const byClient = new Map<string, number>();
  const names = new Map<string, string>();
  let receivedCents = 0;

  for (const row of input.payments) {
    if (!sentOrPaid.has(row.state) || !sameCurrency(row.currency, currency)) continue;
    const cents = whole(row.amountCents);
    if (cents === 0) continue;
    receivedCents += cents;
    const month = Number(row.paidOn.slice(5, 7));
    if (month >= 1 && month <= 12) byMonth[month - 1] = (byMonth[month - 1] ?? 0) + cents;
    const key = row.contactId ?? `none:${row.contactName ?? ""}`;
    byClient.set(key, (byClient.get(key) ?? 0) + cents);
    if (row.contactId && row.contactName) names.set(row.contactId, row.contactName);
  }

  let spentCents = 0;
  const byCategory = new Map<string, number>();
  for (const row of input.expenses) {
    if (!sameCurrency(row.currency, currency)) continue;
    const cents = whole(row.amountCents);
    if (cents === 0) continue;
    spentCents += cents;
    const key = (row.category ?? "").trim().toLowerCase();
    byCategory.set(key, (byCategory.get(key) ?? 0) + cents);
  }

  let busiest: { month: string; cents: number } | null = null;
  for (let index = 0; index < 12; index += 1) {
    const cents = byMonth[index] ?? 0;
    if (cents > 0 && (!busiest || cents > busiest.cents)) {
      busiest = { month: MONTH_LABELS[index] ?? "", cents };
    }
  }

  const clients: YearPageClient[] = [...byClient.entries()]
    .map(([key, cents]) => ({ name: names.get(key) ?? "", cents }))
    .sort((left, right) => right.cents - left.cents || left.name.localeCompare(right.name))
    .slice(0, 3)
    .map((row) => ({ name: row.name, cents: row.cents }));

  let biggestCategory: { label: string; cents: number } | null = null;
  for (const [key, cents] of byCategory) {
    if (!biggestCategory || cents > biggestCategory.cents) {
      biggestCategory = { label: input.categoryLabel(key), cents };
    }
  }

  const leadCounts = new Map<string, { label: string; won: number }>();
  let leadsWon = 0;
  for (const lead of input.leads) {
    if (!lead.wonAt) continue;
    leadsWon += 1;
    const key = (lead.source ?? "").trim().toLowerCase();
    const label = key ? sourceLabel(key) : "Added by hand";
    const existing = leadCounts.get(key);
    if (existing) existing.won += 1;
    else leadCounts.set(key, { label, won: 1 });
  }
  let bestSource: { label: string; won: number } | null = null;
  for (const row of leadCounts.values()) {
    if (!bestSource || row.won > bestSource.won) bestSource = row;
  }

  const owedCents = whole(input.owedCents);
  const taxCents =
    input.taxPercent === null ? null : Math.round((receivedCents * input.taxPercent) / 100);

  return {
    businessName: input.businessName,
    yearLabel: input.yearLabel,
    currency,
    receivedCents,
    refundedCents: whole(input.refundedCents),
    spentCents,
    leftCents: receivedCents - spentCents,
    taxPercent: input.taxPercent,
    taxCents,
    busiest,
    clients,
    biggestCategory,
    owedCents,
    leadsWon,
    bestSource,
    madeOn: input.madeOn,
  };
}

export function yearPageLines(facts: YearPageFacts): Array<{ label: string; value: string }> {
  const money = (cents: number) => hourValueWords(Math.max(0, Math.round(cents)), facts.currency);
  const lines: Array<{ label: string; value: string }> = [
    {
      label: YEAR_PAGE.received,
      value: facts.receivedCents > 0 ? money(facts.receivedCents) : YEAR_PAGE.nothing(facts.yearLabel),
    },
    ...(facts.refundedCents > 0
      ? [{ label: YEAR_PAGE.refunded, value: money(facts.refundedCents) }]
      : []),
    {
      label: YEAR_PAGE.spent,
      value: facts.spentCents > 0 ? money(facts.spentCents) : YEAR_PAGE.noSpending(facts.yearLabel),
    },
    {
      label: YEAR_PAGE.kept,
      value: facts.leftCents < 0 ? `-${money(-facts.leftCents)}` : money(facts.leftCents),
    },
  ];
  if (facts.taxPercent !== null) {
    lines.push({
      label: `${YEAR_PAGE.tax} at ${facts.taxPercent}%`,
      value: money(facts.taxCents ?? 0),
    });
  }
  lines.push({
    label: YEAR_PAGE.busiest,
    value: facts.busiest ? `${facts.busiest.month}, ${money(facts.busiest.cents)}` : YEAR_PAGE.noBusiest,
  });
  lines.push({
    label: YEAR_PAGE.category,
    value: facts.biggestCategory
      ? `${facts.biggestCategory.label}, ${money(facts.biggestCategory.cents)}`
      : YEAR_PAGE.noCategory,
  });
  lines.push({ label: YEAR_PAGE.owed, value: money(facts.owedCents) });
  lines.push({
    label: YEAR_PAGE.leadsWon,
    value: facts.leadsWon > 0 ? facts.leadsWon.toLocaleString("en-US") : YEAR_PAGE.noLeads,
  });
  lines.push({
    label: YEAR_PAGE.bestSource,
    value: facts.bestSource ? facts.bestSource.label : YEAR_PAGE.noLeads,
  });
  return lines;
}

export function yearPageClientLines(
  facts: YearPageFacts,
): Array<{ label: string; value: string }> {
  if (facts.clients.length === 0) {
    return [{ label: YEAR_PAGE.noClients, value: monthPageMoney(0, facts.currency) }];
  }
  return facts.clients.map((client) => ({
    label: client.name || YEAR_PAGE.noName,
    value: monthPageMoney(client.cents, facts.currency),
  }));
}

export function yearPageFilename(businessName: string, yearKey: string): string {
  const name = businessName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${name || "business"}-${yearKey}.pdf`;
}
