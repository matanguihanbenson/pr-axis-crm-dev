/**
 * The tax set-aside is a guide for the owner: a share of the money that came in,
 * shown so it can be put aside before it is spent. The app never files tax.
 */

export const TAX_SET_ASIDE_KEY = "taxSharePercent";
export const TAX_SET_ASIDE_DAYS = 90;

export const TAX_SET_ASIDE_COPY = {
  label: "Set aside for tax",
  hint: "A whole number of percent. Leave it empty to show nothing on Reports.",
  invalid: "Type the tax share as a percentage, like 12.",
  title: "Put aside for tax",
  description: "A share of the money that came in over the last 90 days, so it is set aside before you spend it.",
  empty: "No money received in the last 90 days.",
  line: (received: string, put: string, percent: number) =>
    `${received} received, ${put} to put aside at ${percent}%.`,
  guide:
    "This is a guide for the owner, not tax advice. The app does not file anything.",
  quartersTitle: "Quarter by quarter",
  thisQuarter: "This quarter",
  noQuarterMoney: "No money received",
  quarterHeadline: (received: string, put: string, percent: number) =>
    `${received} received this quarter. ${put} to put aside at ${percent}%.`,
  quarterLine: (percent: number, put: string) => `${put} to put aside at ${percent}%`,
  infoTitle: "Put aside for tax",
  infoBody:
    "Reports adds up the payments received in the last 90 days and shows the share you set in Settings, Business details. It is a guide so you can move that money aside. It is not tax advice, and the app does not file anything with a tax office.",
} as const;

/** A whole number from 1 to 100, or null for an empty field. Null means no share. */
export function parseTaxPercent(typed: string): number | null {
  const text = typed.trim().replace(/%$/, "").trim();
  if (text === "") return null;
  if (!/^\d{1,3}$/.test(text)) return null;
  const value = Number(text);
  return value >= 1 && value <= 100 ? value : null;
}

export function storedTaxPercent(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 100) {
    return value;
  }
  if (typeof value === "string") return parseTaxPercent(value);
  return null;
}

export function taxSetAsideCents(receivedCents: number, percent: number): number {
  return Math.round((receivedCents * percent) / 100);
}

export const TAX_QUARTERS = [
  { key: "q1", label: "Q1 January to March", fromMonth: 1, toMonth: 3 },
  { key: "q2", label: "Q2 April to June", fromMonth: 4, toMonth: 6 },
  { key: "q3", label: "Q3 July to September", fromMonth: 7, toMonth: 9 },
  { key: "q4", label: "Q4 October to December", fromMonth: 10, toMonth: 12 },
] as const;

export type TaxQuarterKey = (typeof TAX_QUARTERS)[number]["key"];

/** The quarter that holds a plain day, as 1 to 4. */
export function taxQuarterOf(day: string): number {
  const month = Number(day.slice(5, 7));
  if (!Number.isFinite(month) || month < 1 || month > 12) return 1;
  return Math.floor((month - 1) / 3) + 1;
}

/** The first and last business day of one quarter of a year. */
export function taxQuarterBounds(year: number, quarter: number): { from: string; to: string } {
  const entry = TAX_QUARTERS[Math.min(3, Math.max(0, quarter - 1))] ?? TAX_QUARTERS[0];
  const lastDay = new Date(Date.UTC(year, entry.toMonth, 0)).getUTCDate();
  return {
    from: `${year}-${String(entry.fromMonth).padStart(2, "0")}-01`,
    to: `${year}-${String(entry.toMonth).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`,
  };
}
