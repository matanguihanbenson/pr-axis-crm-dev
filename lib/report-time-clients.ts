/**
 * Where the hours went, by client, over one window. The words and the shares
 * live here, so the reader and the screen cannot disagree on a total.
 */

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
};

export type TimeByClientEntry = {
  minutes: number;
  contactId: string | null;
  contactName: string | null;
  companyId: string | null;
  companyName: string | null;
};

/** One sentence above the rows: the total hours and how many clients. */
export function timeByClientLine(data: {
  totalMinutes: number;
  clientCount: number;
}): string {
  if (data.totalMinutes === 0) return TIME_BY_CLIENT_COPY.empty;
  const hours = (data.totalMinutes / 60).toFixed(2);
  const clients = data.clientCount === 1 ? "1 client" : `${data.clientCount} clients`;
  return `${hours} hours across ${clients}.`;
}

export function sharePercent(minutes: number, totalMinutes: number): number {
  if (totalMinutes <= 0) return 0;
  return Math.round((minutes / totalMinutes) * 100);
}

/**
 * Groups the window's entries by client, keeps the eight biggest, and sums the
 * rest into one row. A client is the person on the entry, else its company,
 * else the entries with neither.
 */
export function timeByClient(
  entries: ReadonlyArray<TimeByClientEntry>,
  window: { from: string; to: string },
): TimeByClientData {
  const byClient = new Map<string, { key: string; name: string; href: string; minutes: number }>();
  let totalMinutes = 0;

  for (const entry of entries) {
    if (!Number.isFinite(entry.minutes) || entry.minutes <= 0) continue;
    totalMinutes += entry.minutes;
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
    const current = byClient.get(key);
    if (current) {
      current.minutes += entry.minutes;
    } else {
      byClient.set(key, { key, name, href, minutes: entry.minutes });
    }
  }

  const sorted = [...byClient.values()].sort(
    (left, right) => right.minutes - left.minutes || left.name.localeCompare(right.name),
  );
  const shown = sorted.slice(0, TIME_BY_CLIENT_ROWS);
  const rest = sorted.slice(TIME_BY_CLIENT_ROWS);
  const otherMinutes = rest.reduce((sum, row) => sum + row.minutes, 0);

  return {
    from: window.from,
    to: window.to,
    totalMinutes,
    clientCount: sorted.length,
    rows: shown.map((row) => ({
      ...row,
      sharePercent: sharePercent(row.minutes, totalMinutes),
    })),
    otherMinutes,
    otherSharePercent: sharePercent(otherMinutes, totalMinutes),
    otherCount: rest.length,
  };
}
