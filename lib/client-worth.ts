/**
 * What a client paid against what their tracked time was worth. The rules and
 * the words live here, so the block and its tests cannot disagree.
 */

export const CLIENT_WORTH_DAYS = 90;
export const CLIENT_WORTH_ROWS = 8;
export const CLIENT_WORTH_THIN_RATIO = 0.2;

export const CLIENT_WORTH_COPY = {
  title: "Which clients are worth it",
  description:
    "What each client paid against what their tracked time was worth, over the last 90 days, best difference first.",
  empty: "No client has money or time in the last 90 days.",
  paid: "Paid",
  timeValue: "Time value",
  left: "Left",
  everythingElse: "Everything else",
  noRate: "No rate",
  good: "Good",
  thin: "Thin",
  underwater: "Underwater",
  infoTitle: "Which clients are worth it",
  infoBody:
    "This block reads the payments each client made in the last 90 days and the hours logged for them, valued at the client's own hourly rate or the business rate. Paid minus Time value is Left, which can be below zero. Good means more came in than the time was worth. Thin means the two are within 20% either way. Underwater means the time was worth more than was paid. A client with no rate at all shows No rate and sorts after the others. It shows up to eight clients, then one row for the rest.",
} as const;

export type ClientWorthVerdict = "good" | "thin" | "underwater";

export type ClientWorthRow = {
  key: string;
  name: string;
  href: string;
  paidCents: number;
  /** Null when neither the client nor the business has a rate. */
  timeValueCents: number | null;
  /** Null when there is no time value. */
  leftCents: number | null;
  verdict: ClientWorthVerdict | null;
  minutes: number;
};

export type ClientWorthData = {
  from: string;
  to: string;
  rows: ClientWorthRow[];
  otherCount: number;
  other: ClientWorthRow | null;
  currency: string | null;
};

export type ClientWorthInput = {
  contactId: string;
  name: string;
  href: string;
  paidCents: number;
  minutes: number;
  /** The client's own rate, else the business rate, else null. */
  rateCents: number | null;
};

export function clientWorthValueCents(minutes: number, rateCents: number): number {
  return Math.round((minutes / 60) * rateCents);
}

/** Good, Thin or Underwater, from what came in against what the time was worth. */
export function clientWorthVerdict(
  paidCents: number,
  timeValueCents: number,
): ClientWorthVerdict {
  const gap = paidCents - timeValueCents;
  const base = Math.max(Math.abs(paidCents), Math.abs(timeValueCents), 1);
  if (Math.abs(gap) / base <= CLIENT_WORTH_THIN_RATIO) return "thin";
  return gap > 0 ? "good" : "underwater";
}

export function clientWorthWord(verdict: ClientWorthVerdict | null): string | null {
  if (verdict === "good") return CLIENT_WORTH_COPY.good;
  if (verdict === "thin") return CLIENT_WORTH_COPY.thin;
  if (verdict === "underwater") return CLIENT_WORTH_COPY.underwater;
  return null;
}

function toRow(input: ClientWorthInput): ClientWorthRow {
  const timeValueCents =
    input.rateCents === null ? null : clientWorthValueCents(input.minutes, input.rateCents);
  return {
    key: `contact:${input.contactId}`,
    name: input.name,
    href: input.href,
    paidCents: input.paidCents,
    timeValueCents,
    leftCents: timeValueCents === null ? null : input.paidCents - timeValueCents,
    verdict: timeValueCents === null ? null : clientWorthVerdict(input.paidCents, timeValueCents),
    minutes: input.minutes,
  };
}

/**
 * One row per client with money or time, biggest difference first, and clients
 * with no rate last. Only the eight biggest show; the rest fold into one row.
 */
export function clientWorthBlock(
  inputs: ReadonlyArray<ClientWorthInput>,
  window: { from: string; to: string },
  currency: string | null,
): ClientWorthData {
  const rows = inputs
    .filter((input) => input.paidCents > 0 || input.minutes > 0)
    .map(toRow)
    .sort((left, right) => {
      if (left.leftCents === null && right.leftCents !== null) return 1;
      if (left.leftCents !== null && right.leftCents === null) return -1;
      if (left.leftCents !== null && right.leftCents !== null && left.leftCents !== right.leftCents) {
        return right.leftCents - left.leftCents;
      }
      return (
        right.paidCents - left.paidCents ||
        left.name.localeCompare(right.name) ||
        left.key.localeCompare(right.key)
      );
    });

  const shown = rows.slice(0, CLIENT_WORTH_ROWS);
  const rest = rows.slice(CLIENT_WORTH_ROWS);
  let other: ClientWorthRow | null = null;
  if (rest.length > 0) {
    const paidCents = rest.reduce((sum, row) => sum + row.paidCents, 0);
    const minutes = rest.reduce((sum, row) => sum + row.minutes, 0);
    const valueSum = rest.reduce<number | null>((sum, row) => {
      if (row.timeValueCents === null) return sum;
      return (sum ?? 0) + row.timeValueCents;
    }, null);
    other = {
      key: "other",
      name: CLIENT_WORTH_COPY.everythingElse,
      href: "/reports?view=clients",
      paidCents,
      timeValueCents: valueSum,
      leftCents: valueSum === null ? null : paidCents - valueSum,
      verdict: valueSum === null ? null : clientWorthVerdict(paidCents, valueSum),
      minutes,
    };
  }

  return { from: window.from, to: window.to, rows: shown, otherCount: rest.length, other, currency };
}
