/**
 * The words and the price math for a service. This file holds no database call,
 * so a client component can use the same words the server prints.
 *
 * A price is always whole cents. `25.00` typed by the owner is 2500 here, and
 * `0` is said as one word.
 */

export type ServiceEarning = {
  name: string;
  invoiceMoneyCents: number;
};

export type ServiceRow = {
  id: string;
  name: string;
  priceCents: number;
  lengthMinutes: number;
  description: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  /** Bookings this year, real ones only: a test booking does not count. */
  bookings: number;
  /** Completed real bookings in the current business month. */
  monthCompleted: number;
  /** What those bookings came to at the price saved on each visit. */
  moneyCents: number;
  bookingsWords: string;
  moneyWords: string;
  invoiceCount: number;
  invoiceMoneyCents: number;
  invoiceMoneyWords: string;
  invoiceWords: string;
};

export type ServicesPageData = {
  rows: ServiceRow[];
  band: string;
  mostBooked: ServiceRow | null;
  bestEarning: ServiceEarning | null;
  bestEarningLine: string;
  currency: string | null;
  allTotal: number;
};

export type ServiceInput = {
  name: string;
  priceCents: number;
  lengthMinutes: number;
  description: string | null;
  offered: boolean;
};

export type ServiceSave =
  | { saved: true; id: string }
  | { saved: false; reason: "duplicate" | "missing" };

export const SERVICES_EMPTY = {
  page: "No service is set up yet. Add the first one and your booking page can offer it.",
  search: "No services match that search.",
  offered: "No services are offered yet.",
  inactive: "No services are marked no longer offered.",
  noBilled: "No billed money yet.",
} as const;

/** The availability filter on the services list. Empty means all services. */
export type ServicesAvailability = "" | "offered" | "inactive";

export function parseServicesAvailability(value: string | null | undefined): ServicesAvailability {
  return value === "offered" || value === "inactive" ? value : "";
}

export function servicesEmptyLine({
  total,
  query,
  availability,
}: {
  total: number;
  query?: string;
  availability?: string;
}): string {
  if (total === 0) return SERVICES_EMPTY.page;
  if (query?.trim()) return SERVICES_EMPTY.search;
  if (availability === "offered") return SERVICES_EMPTY.offered;
  if (availability === "inactive") return SERVICES_EMPTY.inactive;
  return SERVICES_EMPTY.page;
}

export const SERVICE_NAME_TAKEN =
  "A service with this name is already in your business. Choose another name.";

export const SERVICE_NOT_FOUND = "That service is not in this business.";

/** A typed price, held in whole cents. `25.00` is 2500 and `0` is free. */
export function parsePriceToCents(input: string): number | null {
  const value = input.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const [whole, part = ""] = value.split(".");
  const cents = Number(whole) * 100 + Number(part.padEnd(2, "0"));
  return Number.isSafeInteger(cents) ? cents : null;
}

function currencyCode(currency: string | null): string {
  return (currency ?? "USD").toUpperCase() || "USD";
}

function money(cents: number, currency: string | null, whole: boolean): string {
  const code = currencyCode(currency);
  const amount = cents / 100;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    }).format(amount);
  } catch {
    return `${code} ${amount.toFixed(2)}`;
  }
}

/** A price on a row. A price of 0 is said as one word. */
export function priceWords(cents: number, currency: string | null = null): string {
  if (cents === 0) return "Free";
  return money(cents, currency, false);
}

export function lengthWords(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  if (rest === 0) return `${hours} ${hours === 1 ? "hr" : "hrs"}`;
  return `${hours} ${hours === 1 ? "hr" : "hrs"} ${rest} min`;
}

export function bookingsWords(bookings: number): string {
  if (bookings === 0) return "Never booked.";
  return `${bookings} ${bookings === 1 ? "booking" : "bookings"} this year`;
}

export function moneyWords(cents: number, currency: string | null = null): string {
  if (cents === 0) return "None yet";
  return money(cents, currency, false);
}

/** Billed money always shows a plain amount, including $0.00. */
export function billedMoneyWords(cents: number, currency: string | null = null): string {
  return money(Number.isFinite(cents) && cents > 0 ? cents : 0, currency, false);
}

export function serviceInvoiceWords(
  count: number,
  cents: number,
  currency: string | null = null,
): string {
  const times = Number.isFinite(count) && count > 0 ? Math.trunc(count) : 0;
  return `${times} ${times === 1 ? "time" : "times"} on invoices in the last 12 months, ${billedMoneyWords(cents, currency)} billed`;
}

export function oneYearAgoDay(today: string): string {
  const [year, month, day] = today.split("-").map(Number);
  if (!year || !month || !day) return today;
  const previousYear = year - 1;
  const lastDay = new Date(Date.UTC(previousYear, month, 0)).getUTCDate();
  const keptDay = Math.min(day, lastDay);
  return `${previousYear}-${String(month).padStart(2, "0")}-${String(keptDay).padStart(2, "0")}`;
}

export function bestEarningWords(
  best: ServiceEarning | null | undefined,
  totalBilledCents: number,
): string {
  if (!best || best.invoiceMoneyCents <= 0 || totalBilledCents <= 0) {
    return SERVICES_EMPTY.noBilled;
  }
  const share = Math.round((best.invoiceMoneyCents / totalBilledCents) * 100);
  return `Best earning service: ${best.name}, ${share}% of billed money.`;
}

/**
 * One sentence with the size of the catalog: how many services, how many are
 * still offered, and the cheapest and dearest price. A single price reads as
 * one number, not as a range from itself to itself.
 */
export function servicesBand(
  rows: ReadonlyArray<{ priceCents: number; active: boolean }>,
  currency: string | null = null,
): string {
  if (rows.length === 0) return SERVICES_EMPTY.page;
  const count = rows.length;
  const offered = rows.filter((row) => row.active).length;
  const prices = rows.map((row) => row.priceCents);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const head = `${count} ${count === 1 ? "service" : "services"}, ${
    offered === 0 ? "none still offered" : `${offered} still offered`
  }`;
  const range =
    low === high
      ? money(low, currency, true)
      : `from ${money(low, currency, true)} to ${money(high, currency, true)}`;
  return `${head}, ${range}.`;
}

/** The service with the most real bookings this year, in words. */
export function mostBookedWords(
  row: { name: string; bookings: number } | null | undefined,
): string | null {
  if (!row || row.bookings === 0) return null;
  return `Your most booked service is ${row.name}, ${row.bookings} ${
    row.bookings === 1 ? "time" : "times"
  } this year.`;
}
