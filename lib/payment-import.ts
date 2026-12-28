import { parseInvoicePaymentAmount } from "@/lib/invoice-words";
import { parseCsv } from "@/lib/utils/csv";

/** One page, no writing until the owner confirms. */
export const PAYMENT_IMPORT = {
  title: "Import payments from a bank file",
  description: "Paste or open a CSV of deposits, check each match, then add the payments in one press.",
  needs:
    "The file needs a date column, an amount column, and a client name or a reference so each payment can find its invoice.",
  pasteLabel: "Paste the CSV here",
  pasteHint: "The first row holds the column names.",
  fileLabel: "Or open a CSV file",
  emptyFile: "That file has no rows we can read. Check it holds a date, an amount and a client name or reference.",
  noDates: "We could not find a date column. Name one column Date, Paid or Posted.",
  noAmounts: "We could not find an amount column. Name one column Amount, Credit or Deposit.",
  noWho: "We could not find who paid. Add a column named Client, Customer, Payer, Description or Reference.",
  tooMany: (limit: number) => `That file has more than ${limit} rows. Split it and try again.`,
  columns: {
    row: "Row",
    day: "Day",
    who: "Paid by",
    amount: "Amount",
    invoice: "Invoice",
    problem: "What we could not read",
  },
  none: "No invoice",
  chooseInvoice: "Choose the invoice for row",
  add: "Add these payments",
  adding: "Adding the payments...",
  saved: (count: number) => `${count} payment${count === 1 ? "" : "s"} added.`,
  partlySaved: (saved: number, failed: number) =>
    `${saved} payment${saved === 1 ? "" : "s"} added. ${failed} row${failed === 1 ? "" : "s"} did not save.`,
  failed: "No payments were added. Nothing was written.",
  rowFailed: (row: number) => `Row ${row} did not save:`,
  noRows: "No usable rows yet.",
  noMoney: "Your role does not show money, so payment imports stay hidden.",
  badDate: "The day is not a date we can read.",
  badAmount: "The amount is not money we can read.",
  noInvoiceChosen: "No invoice chosen, so this row is skipped.",
} as const;

export type ImportInvoiceOption = {
  id: string;
  number: string;
  clientName: string | null;
  currency: string;
  owedCents: number;
  issueDate: string;
};

export type PaymentImportRow = {
  /** The file line, counting the header as line 1. */
  line: number;
  day: string | null;
  amountCents: number | null;
  who: string;
  reference: string | null;
  problem: string | null;
  /** The invoice the page proposes, or null when nothing fits. */
  invoiceId: string | null;
};

const HEADER = {
  day: /^(date|paid|paid on|posted|posting date|transaction date|value date|day)$/i,
  amount: /^(amount|credit|deposit|money in|value|total|net)$/i,
  who: /^(name|client|client name|customer|payer|from|description|details|particulars|payee)$/i,
  reference: /^(reference|ref|invoice|invoice number|memo|note|notes|transaction)\b/i,
};

function cell(row: string[], index: number): string {
  const value = index >= 0 ? row[index] : undefined;
  return (value ?? "").trim();
}

/** `12/11/2026` is day first unless only the second number can be a month. */
export function importDay(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (iso) {
    const [, year, month, day] = iso;
    const at = new Date(`${year}-${month!.padStart(2, "0")}-${day!.padStart(2, "0")}T00:00:00.000Z`);
    return Number.isNaN(at.getTime()) ? null : at.toISOString().slice(0, 10);
  }
  const split = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(text);
  if (!split) return null;
  const first = Number(split[1]);
  const second = Number(split[2]);
  const rawYear = Number(split[3]);
  const year = rawYear < 100 ? 2000 + rawYear : rawYear;
  // Day first, the way a Philippine bank writes it, unless only the first
  // number can be the month.
  const monthFirst = second > 12 && first <= 12;
  const day = monthFirst ? second : first;
  const month = monthFirst ? first : second;
  const at = new Date(Date.UTC(year, month - 1, day));
  if (
    at.getUTCFullYear() !== year ||
    at.getUTCMonth() !== month - 1 ||
    at.getUTCDate() !== day
  ) {
    return null;
  }
  return at.toISOString().slice(0, 10);
}

/** Money with a symbol, spaces or brackets is read; a zero or a minus amount is not money in. */
export function importAmountCents(value: string): number | null {
  const text = value.replace(/[\s₱$€£¥]/g, "").replace(/^\((.*)\)$/, "-$1");
  if (!text) return null;
  const parsed = parseInvoicePaymentAmount(text.replace(/^\+/, ""));
  if (!parsed.ok || parsed.cents <= 0) return null;
  return parsed.cents;
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Reads the whole file in one pass. A row with a problem is kept and named, so
 * the owner can see what failed instead of a shorter table she cannot explain.
 */
export function readPaymentImport(
  text: string,
  limit: number,
): { ok: true; rows: PaymentImportRow[]; ignored: number } | { ok: false; error: string } {
  const table = parseCsv(text).filter((row) => row.some((value) => value.trim()));
  if (table.length < 2) return { ok: false, error: PAYMENT_IMPORT.emptyFile };
  const header = table[0] ?? [];
  const dayIndex = header.findIndex((value) => HEADER.day.test(value.trim()));
  const amountIndex = header.findIndex((value) => HEADER.amount.test(value.trim()));
  const whoIndex = header.findIndex((value) => HEADER.who.test(value.trim()));
  const referenceIndex = header.findIndex((value) => HEADER.reference.test(value.trim()));
  if (dayIndex < 0) return { ok: false, error: PAYMENT_IMPORT.noDates };
  if (amountIndex < 0) return { ok: false, error: PAYMENT_IMPORT.noAmounts };
  if (whoIndex < 0 && referenceIndex < 0) return { ok: false, error: PAYMENT_IMPORT.noWho };

  const body = table.slice(1);
  if (body.length > limit) return { ok: false, error: PAYMENT_IMPORT.tooMany(limit) };

  const rows: PaymentImportRow[] = body.map((row, index) => {
    const who = cell(row, whoIndex);
    const reference = cell(row, referenceIndex) || null;
    const day = importDay(cell(row, dayIndex));
    const amountCents = importAmountCents(cell(row, amountIndex));
    const problem = !day
      ? PAYMENT_IMPORT.badDate
      : amountCents === null
        ? PAYMENT_IMPORT.badAmount
        : null;
    return {
      line: index + 2,
      day,
      amountCents,
      who: who || reference || "",
      reference,
      problem,
      invoiceId: null,
    };
  });

  return { ok: true, rows, ignored: table.length - 1 - body.length };
}

const OLDEST_FIRST = (left: ImportInvoiceOption, right: ImportInvoiceOption) =>
  left.issueDate.localeCompare(right.issueDate) ||
  left.number.localeCompare(right.number, undefined, { numeric: true });

/**
 * Same client name or the invoice number in the text, the amount no bigger than
 * what is still owed, oldest owed invoice first. Nothing is written here.
 */
export function proposeInvoice(
  row: Pick<PaymentImportRow, "amountCents" | "who" | "reference">,
  invoices: ReadonlyArray<ImportInvoiceOption>,
): string | null {
  if (row.amountCents === null || row.amountCents <= 0) return null;
  const text = normalize([row.who, row.reference ?? ""].join(" "));
  if (!text) return null;
  const named = invoices
    .filter((invoice) => {
      if (invoice.owedCents < row.amountCents!) return false;
      const client = normalize(invoice.clientName ?? "");
      if (client && (text.includes(client) || client.includes(text))) return true;
      const number = normalize(invoice.number);
      return Boolean(number) && text.includes(number);
    })
    .sort(OLDEST_FIRST);
  return named[0]?.id ?? null;
}

/** Fills each row's proposed invoice, keeping a problem row as it is. */
export function matchImportRows(
  rows: ReadonlyArray<PaymentImportRow>,
  invoices: ReadonlyArray<ImportInvoiceOption>,
): PaymentImportRow[] {
  return rows.map((row) =>
    row.problem ? row : { ...row, invoiceId: proposeInvoice(row, invoices) },
  );
}
