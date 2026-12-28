import { formatMoney } from "@/lib/utils/money";

/** The year in twelve rows, so Ana can point at the shape of her year. */
export const YEAR_MONTHS = {
  title: "Month by month",
  empty: "No money moved this year.",
  best: (month: string, words: string) => `Your best month was ${month}, ${words}.`,
  heaviest: (month: string, words: string) => `Your heaviest month for spending was ${month}, ${words}.`,
  noBest: "No money came in this year.",
  noHeaviest: "No money went out this year.",
  legendIn: "Money in",
  legendOut: "Money out",
} as const;

export type YearMonthRow = {
  key: string;
  label: string;
  inCents: number;
  outCents: number;
  /** The money in figure, ready to print, never a wrap into the bar. */
  inWords: string;
  outWords: string;
  /** Bar width out of 100, on one scale for money in and money out. */
  inPercent: number;
  outPercent: number;
};

export type YearMonthCurrency = {
  currency: string;
  rows: YearMonthRow[];
  best: string;
  heaviest: string | null;
};

export type YearMonthFacts = {
  currencies: YearMonthCurrency[];
  empty: boolean;
};

export type YearMonthSource = {
  key: string;
  label: string;
  inCents: number;
  outCents: number;
};

/**
 * Twelve rows per currency, January first, with one bar scale across both
 * sides and the two plain lines under the rows.
 */
export function buildYearMonths(
  months: ReadonlyArray<{ key: string; label: string }>,
  totals: ReadonlyArray<{ currency: string; months: YearMonthSource[] }>,
  businessCurrency: string | null,
): YearMonthFacts {
  const primary = (businessCurrency ?? "").trim().toUpperCase();
  const currencies = [...totals]
    .filter((entry) => entry.currency)
    .sort((left, right) => {
      if (primary) {
        if (left.currency === primary) return -1;
        if (right.currency === primary) return 1;
      }
      return left.currency.localeCompare(right.currency);
    })
    .map((entry) => {
      const byKey = new Map(entry.months.map((month) => [month.key, month]));
      const scale = Math.max(
        ...months.map((month) => {
          const found = byKey.get(month.key);
          return Math.max(found?.inCents ?? 0, found?.outCents ?? 0);
        }),
        0,
      );
      const rows: YearMonthRow[] = months.map((month) => {
        const found = byKey.get(month.key);
        const inCents = Math.max(0, Math.round(found?.inCents ?? 0));
        const outCents = Math.max(0, Math.round(found?.outCents ?? 0));
        const percent = (cents: number) => (scale > 0 ? Math.round((cents / scale) * 100) : 0);
        return {
          key: month.key,
          label: month.label,
          inCents,
          outCents,
          inWords: formatMoney(inCents / 100, entry.currency),
          outWords: formatMoney(outCents / 100, entry.currency),
          inPercent: percent(inCents),
          outPercent: percent(outCents),
        };
      });
      let best: YearMonthRow | null = null;
      let heaviest: YearMonthRow | null = null;
      for (const row of rows) {
        if (row.inCents > 0 && (!best || row.inCents > best.inCents)) best = row;
        if (row.outCents > 0 && (!heaviest || row.outCents > heaviest.outCents)) heaviest = row;
      }
      return {
        currency: entry.currency,
        rows,
        best: best ? YEAR_MONTHS.best(best.label, best.inWords) : YEAR_MONTHS.noBest,
        heaviest: heaviest
          ? YEAR_MONTHS.heaviest(heaviest.label, heaviest.outWords)
          : null,
      };
    });
  return {
    currencies,
    empty:
      currencies.length === 0 ||
      currencies.every((entry) =>
        entry.rows.every((row) => row.inCents === 0 && row.outCents === 0),
      ),
  };
}
