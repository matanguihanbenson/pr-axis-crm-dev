/**
 * The words and the small rules of a deposit invoice. The quote page, the
 * server action and the tests share this module, so the line, the share and the
 * refusal lines live in one place.
 */

export const INVOICE_DEPOSIT = {
  press: "Make a deposit invoice",
  open: "Open the deposit invoice",
  making: "Making the deposit invoice...",
  toast: "Deposit invoice made",
  detail: "The draft invoice is open.",
  failed: "The deposit invoice was not made. Try again.",
  shareFailed:
    "The draft invoice was made, but its amount is still the full quote. Open it and change the amount.",
  confirmTitle: "Make a deposit invoice",
  confirm: (number: string) => `This makes one draft invoice for a share of accepted quote ${number}.`,
  shareLegend: "Share of the quote",
  percent30: "30%",
  percent50: "50%",
  full: "Full amount",
  amountLabel: (currency: string | null) => (currency ? `Amount in ${currency}` : "Amount"),
  amountHint: "Type an amount instead of a share.",
  confirmPress: "Make the deposit invoice",
  notAccepted: "Only an accepted quote can start a deposit invoice.",
  notFound: "That quote is not in this business.",
  noValue: "Only an accepted quote with a value above zero can start a deposit invoice.",
  alreadyDeposit: "This quote already has a deposit invoice.",
  zero: "Enter an amount above zero.",
  above: (amountWords: string) => `Enter ${amountWords} or less.`,
  badNumber: "Type an amount like 1,200 or 1200.50.",
} as const;

export const DEPOSIT_PERCENTS = [30, 50, 100] as const;
export type DepositPercent = (typeof DEPOSIT_PERCENTS)[number];
export const DEPOSIT_DEFAULT_PERCENT: DepositPercent = 50;

const DEPOSIT_LINE_MARK = " deposit for quote ";
const AMOUNT = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;

/** "50% deposit for quote Q-104", or "Deposit for quote Q-104" for a typed share. */
export function depositLineWords(number: string, percent: DepositPercent | null): string {
  return percent ? `${percent}% deposit for quote ${number}` : `Deposit for quote ${number}`;
}

/** True when an invoice line says the invoice is a deposit for a quote. */
export function isDepositInvoiceLine(description: string): boolean {
  return description.toLowerCase().includes(DEPOSIT_LINE_MARK.trim());
}

/** The share of a quote total, rounded to the nearest cent. */
export function depositCents(totalCents: number, percent: DepositPercent | number): number {
  return Math.round((Math.max(0, totalCents) * percent) / 100);
}

/** The amount shown in the field, like 1200.00. */
export function depositAmountText(cents: number): string {
  return (Math.max(0, Math.round(cents)) / 100).toFixed(2);
}

export function parseDepositAmount(
  input: string,
  totalCents: number,
  currency: string | null,
): { ok: true; cents: number } | { ok: false; error: string } {
  const trimmed = input.trim();
  if (!AMOUNT.test(trimmed)) return { ok: false, error: INVOICE_DEPOSIT.badNumber };
  const [whole, decimal = ""] = trimmed.replace(/,/g, "").split(".");
  const cents = Number(whole) * 100 + Number((decimal + "00").slice(0, 2));
  if (!Number.isSafeInteger(cents)) return { ok: false, error: INVOICE_DEPOSIT.badNumber };
  if (cents <= 0) return { ok: false, error: INVOICE_DEPOSIT.zero };
  if (cents > totalCents) {
    return { ok: false, error: INVOICE_DEPOSIT.above(moneyWords(totalCents, currency)) };
  }
  return { ok: true, cents };
}

function moneyWords(cents: number, currency: string | null): string {
  const code = (currency ?? "USD").toUpperCase() || "USD";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${code} ${(cents / 100).toFixed(2)}`;
  }
}
