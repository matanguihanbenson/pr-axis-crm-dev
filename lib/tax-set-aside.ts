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
