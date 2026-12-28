import { formatMoney } from "@/lib/utils/money";

/** The one file the owner hands to an accountant. It never files tax. */
export const TAX_PACK = {
  title: "Tax pack",
  button: "Download the tax pack",
  description: "Money in, money refunded, what you spent and what you kept, for the year.",
  parts: {
    moneyIn: "Money in from clients",
    refunded: "Money refunded",
    spent: "What you spent",
    kept: "What you kept",
  },
  categories: "What you spent, by category",
  categoriesEmpty: (year: string) => `No money spent in ${year}.`,
  receivedEmpty: (year: string) => `No money received in ${year}.`,
  refundedEmpty: (year: string) => `No money refunded in ${year}.`,
  taxLabel: "Set aside for tax",
  taxSetAside: (percent: number) => `Set aside for tax at ${percent}%`,
  taxNone: "No tax share is set, so nothing is set aside.",
  taxEmpty: "No money received in the last 90 days.",
  otherCurrencies: (codes: readonly string[]) => {
    if (codes.length === 0) return null;
    const list = codes.length === 1 ? codes[0] : `${codes.slice(0, -1).join(", ")} and ${codes.at(-1)}`;
    return `Spending in ${list} is counted in its own block, not here.`;
  },
  failed: "The tax pack could not be made.",
} as const;

export type TaxPackPart = {
  label: string;
  value: string;
};

export type TaxPackFacts = {
  businessName: string;
  yearLabel: string;
  title: string;
  periodLabel: string;
  lines: TaxPackPart[];
  listHeading: string;
  list: TaxPackPart[];
  footer: string;
  infoTitle: string;
};

export type TaxPackCurrencyBlock = {
  currency: string;
  inCents: number;
  refundedCents: number;
  outCents: number;
  keptCents: number;
};

export type TaxPackSpending = {
  currency: string;
  rows: Array<{ label: string; amountCents: number }>;
  otherCurrencies: string[];
};

/**
 * One line per part per currency, so two currencies never become one number.
 * An empty year keeps every part and says so in plain words.
 */
export function taxPackLines(input: {
  yearLabel: string;
  blocks: ReadonlyArray<TaxPackCurrencyBlock>;
  taxPercent: number | null;
  taxSetAsideCents: number | null;
  taxReceivedCents: number;
  currency: string | null;
}): TaxPackPart[] {
  const parts: TaxPackPart[] = [];
  const money = (cents: number, currency: string | null) =>
    formatMoney(Math.round(cents) / 100, currency);
  const year = input.yearLabel;

  const perCurrency = (key: keyof typeof TAX_PACK.parts, pick: (block: TaxPackCurrencyBlock) => number) => {
    input.blocks.forEach((block) => {
      parts.push({
        label: `${TAX_PACK.parts[key]} · ${block.currency}`,
        value: money(pick(block), block.currency),
      });
    });
  };

  if (input.blocks.length === 0) {
    parts.push({ label: TAX_PACK.parts.moneyIn, value: TAX_PACK.receivedEmpty(year) });
    parts.push({ label: TAX_PACK.parts.refunded, value: TAX_PACK.refundedEmpty(year) });
    parts.push({ label: TAX_PACK.parts.spent, value: TAX_PACK.categoriesEmpty(year) });
    parts.push({ label: TAX_PACK.parts.kept, value: money(0, input.currency) });
  } else {
    perCurrency("moneyIn", (block) => block.inCents);
    perCurrency("refunded", (block) => block.refundedCents);
    perCurrency("spent", (block) => block.outCents);
    perCurrency("kept", (block) => block.keptCents);
  }

  if (input.taxPercent === null) {
    parts.push({ label: TAX_PACK.taxLabel, value: TAX_PACK.taxNone });
  } else {
    parts.push({
      label: TAX_PACK.taxSetAside(input.taxPercent),
      value:
        input.taxReceivedCents > 0
          ? money(input.taxSetAsideCents ?? 0, input.currency)
          : TAX_PACK.taxEmpty,
    });
  }
  return parts;
}

export function taxPackCategoryLines(
  spending: ReadonlyArray<TaxPackSpending>,
  yearLabel: string,
): TaxPackPart[] {
  const lines: TaxPackPart[] = [];
  for (const block of spending) {
    block.rows.forEach((row) => {
      lines.push({
        label: `${row.label} · ${block.currency}`,
        value: formatMoney(row.amountCents / 100, block.currency),
      });
    });
  }
  if (lines.length === 0) {
    lines.push({ label: TAX_PACK.categories, value: TAX_PACK.categoriesEmpty(yearLabel) });
  }
  return lines;
}

/** The year the chosen Reports range belongs to. */
export function taxPackYearFor(range: string, today: string): string {
  const year = Number(today.slice(0, 4));
  if (range === "last-month" && today.slice(5, 7) === "01") return String(year - 1);
  return String(year);
}

export function taxPackFilename(businessName: string, year: string): string {
  const name = businessName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${name || "business"}-tax-pack-${year}.pdf`;
}
