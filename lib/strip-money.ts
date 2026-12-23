import { formatMoney } from "@/lib/utils/money";

export type StripMoneyRow = { currency: string; cents: number };

export function stripMoneyValues(
  rows: ReadonlyArray<StripMoneyRow>,
  currency: string | null | undefined,
): string[] {
  const list = rows.length > 0 ? rows : [{ currency: (currency || "USD").toUpperCase(), cents: 0 }];
  return list.map((row) => formatMoney(row.cents / 100, row.currency));
}
