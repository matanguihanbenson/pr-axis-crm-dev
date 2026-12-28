/**
 * Where the hours went, by client, over one window. The words and the shares
 * live here, so the reader and the screen cannot disagree on a total.
 */

/**
 * The value of tracked hours always reads with cents, so a month is worth
 * `$225.00` and never `$225`: an hourly rate is money per hour, not a total.
 */
export function hourValueWords(cents: number, currency: string | null): string {
  const code = currency?.toUpperCase() || "USD";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${code} ${(cents / 100).toFixed(2)}`;
  }
}

export const TIME_BY_CLIENT_DAYS = 30;
export const TIME_BY_CLIENT_ROWS = 8;

export const TIME_BY_CLIENT_COPY = {
  title: "Where your time went",
  description: "Logged hours by client over the last 30 days, biggest first.",
  empty: "No time tracked in the last 30 days.",
  everythingElse: "Everything else",
  noClient: "No client",
  hours: "Hours",
  share: "Share",
  value: "Value",
  ownRateOne: "One client is valued at its own rate.",
  ownRateMany: (count: number) => `${count} clients are valued at their own rates.`,
  infoTitle: "Where your time went",
  infoBody:
    "This block reads the hours you and your team logged in the last 30 days and groups them by the client on each entry. It shows up to eight clients, biggest hours first, and one last row for the rest. The share is that client's hours as a percentage of all the hours logged in the window. Press a row to open the client.",
} as const;

export type TimeByClientRow = {
  key: string;
  name: string;
  href: string;
  minutes: number;
  sharePercent: number;
  /** Null when neither this client nor the business has a rate. */
  valueCents: number | null;
  /** True when the row's value came from the client's own rate. */
  ownRate: boolean;
};

export type TimeByClientData = {
  from: string;
  to: string;
  totalMinutes: number;
  clientCount: number;
  rows: TimeByClientRow[];
  otherMinutes: number;
  otherSharePercent: number;
  otherCount: number;
  otherValueCents: number | null;
  /** The business rate. Null when the business set none. */
  hourlyRateCents: number | null;
  currency: string | null;
  /** The sum of the rows that have a value. Null when no client has a rate. */
  valueCents: number | null;
  /** Clients in the window that carry their own rate. */
  ownRateCount: number;
};

export type TimeByClientEntry = {
  minutes: number;
  contactId: string | null;
  contactName: string | null;
  /** The client's own rate. Null follows the business rate. */
  contactRateCents?: number | null;
  companyId: string | null;
  companyName: string | null;
};

/** One sentence above the rows: the total hours and how many clients. */
export function timeByClientLine(data: {
  totalMinutes: number;
  clientCount: number;
  valueCents?: number | null;
  currency?: string | null;
}): string {
  if (data.totalMinutes === 0) return TIME_BY_CLIENT_COPY.empty;
  const hours = (data.totalMinutes / 60).toFixed(2);
  const clients = data.clientCount === 1 ? "1 client" : `${data.clientCount} clients`;
  const value = data.valueCents ?? null;
  if (value !== null) {
    return `${hours} hours across ${clients}, ${hourValueWords(value, data.currency ?? null)}.`;
  }
  return `${hours} hours across ${clients}.`;
}

export function sharePercent(minutes: number, totalMinutes: number): number {
  if (totalMinutes <= 0) return 0;
  return Math.round((minutes / totalMinutes) * 100);
}

/** One hour of tracked time, in cents, at the given rate. */
export function hourValueCents(minutes: number, hourlyRateCents: number): number {
  return Math.round((minutes / 60) * hourlyRateCents);
}

export type ClientTimeRow = {
  key: string;
  name: string;
  href: string;
  minutes: number;
  /** The client's own rate, or null when it follows the business rate. */
  ownRate: number | null;
};

/** Every client with logged minutes, before the top eight cut. */
export function groupClientTime(
  entries: ReadonlyArray<TimeByClientEntry>,
): ClientTimeRow[] {
  const byClient = new Map<string, ClientTimeRow>();
  for (const entry of entries) {
    if (!Number.isFinite(entry.minutes) || entry.minutes <= 0) continue;
    const key = entry.contactId
      ? `contact:${entry.contactId}`
      : entry.companyId
        ? `company:${entry.companyId}`
        : "none";
    const href = entry.contactId
      ? `/contacts/${entry.contactId}`
      : entry.companyId
        ? `/companies/${entry.companyId}`
        : "/contacts";
    const name = entry.contactId
      ? (entry.contactName?.trim() || TIME_BY_CLIENT_COPY.noClient)
      : entry.companyId
        ? (entry.companyName?.trim() || TIME_BY_CLIENT_COPY.noClient)
        : TIME_BY_CLIENT_COPY.noClient;
    const ownRate = entry.contactId ? (entry.contactRateCents ?? null) : null;
    const current = byClient.get(key);
    if (current) {
      current.minutes += entry.minutes;
      current.ownRate ??= ownRate;
    } else {
      byClient.set(key, { key, name, href, minutes: entry.minutes, ownRate });
    }
  }
  return [...byClient.values()];
}

/**
 * Groups the window's entries by client, keeps the eight biggest, and sums the
 * rest into one row. A client is the person on the entry, else its company,
 * else the entries with neither. A client's own rate wins over the business one.
 */
export function timeByClient(
  entries: ReadonlyArray<TimeByClientEntry>,
  window: { from: string; to: string },
  options: { hourlyRateCents?: number | null; currency?: string | null } = {},
): TimeByClientData {
  const hourlyRateCents = options.hourlyRateCents ?? null;
  const grouped = groupClientTime(entries);
  const totalMinutes = grouped.reduce((sum, row) => sum + row.minutes, 0);
  const sorted = grouped.sort(
    (left, right) => right.minutes - left.minutes || left.name.localeCompare(right.name),
  );
  const shown = sorted.slice(0, TIME_BY_CLIENT_ROWS);
  const rest = sorted.slice(TIME_BY_CLIENT_ROWS);
  const otherMinutes = rest.reduce((sum, row) => sum + row.minutes, 0);
  const rateFor = (row: ClientTimeRow) => row.ownRate ?? hourlyRateCents;
  const valueOf = (minutes: number, rate: number | null) =>
    rate === null ? null : hourValueCents(minutes, rate);
  const otherValue = rest.reduce<number | null>((sum, row) => {
    const value = valueOf(row.minutes, rateFor(row));
    if (value === null) return sum;
    return (sum ?? 0) + value;
  }, null);
  const ownRateCount = sorted.filter((row) => row.ownRate !== null).length;
  const totalValue = shown.reduce<number | null>((sum, row) => {
    const value = valueOf(row.minutes, rateFor(row));
    if (value === null) return sum;
    return (sum ?? 0) + value;
  }, otherValue);

  return {
    from: window.from,
    to: window.to,
    totalMinutes,
    clientCount: sorted.length,
    rows: shown.map((row) => ({
      ...row,
      sharePercent: sharePercent(row.minutes, totalMinutes),
      valueCents: valueOf(row.minutes, rateFor(row)),
      ownRate: row.ownRate !== null,
    })),
    otherMinutes,
    otherSharePercent: sharePercent(otherMinutes, totalMinutes),
    otherCount: rest.length,
    otherValueCents: otherValue,
    hourlyRateCents,
    currency: options.currency ?? null,
    valueCents: totalValue,
    ownRateCount,
  };
}
