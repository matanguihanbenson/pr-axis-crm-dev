import { formatMoney } from "@/lib/utils/money";
import {
  clientHref,
  clientPath,
  type RangePayment,
} from "@/lib/range-payments";
import { incomeSharePercent } from "@/lib/report-income";

export const TOP_CLIENTS_LIMIT = 5;

export const TOP_CLIENTS = {
  title: "Who pays you the most",
  description:
    "The five clients who brought in the most money in this range, largest first. Refunded money is not counted.",
  share: (percent: number) => `${percent}% of what came in`,
  more: (count: number) =>
    `${count.toLocaleString("en-US")} more ${count === 1 ? "client" : "clients"}.`,
  empty: (when: string) => `No money has come in ${when}.`,
  oneClient: (when: string) => `All of your money came from one client ${when}.`,
  most: (name: string, amount: string, total: string) =>
    `${name} brought in the most, ${amount} of ${total}.`,
  moreThanHalf: (name: string, amount: string, total: string, when: string) =>
    `${name} brought in more than half your money ${when}, ${amount} of ${total}.`,
} as const;

/** "this year" and the like, so the empty and one-client lines name the range. */
export function topClientsWhen(slug: string): string {
  if (slug === "this-month") return "this month";
  if (slug === "last-month") return "last month";
  if (slug === "this-quarter") return "this quarter";
  if (slug === "this-year") return "this year";
  return "in this range";
}

export type TopClientRow = {
  key: string;
  name: string;
  /** Null when the payer has no contact or company page to open. */
  href: string | null;
  amountCents: number;
  sharePercent: number;
};

export type TopClientsFacts = {
  rows: TopClientRow[];
  more: number;
  totalCents: number;
  empty: boolean;
  oneClient: boolean;
};

/**
 * Money received per client, largest first. A payment with no client name has
 * nowhere to link and would break the shares, so it is left out of the rows and
 * the total together.
 */
export function buildTopClients(
  payments: ReadonlyArray<RangePayment>,
  limit = TOP_CLIENTS_LIMIT,
): TopClientsFacts {
  const byClient = new Map<
    string,
    { name: string; href: string | null; amountCents: number }
  >();

  for (const payment of payments) {
    const name = (payment.clientName ?? "").trim();
    if (name === "") continue;
    const href = clientHref(payment);
    const key = href ? `${href.kind}:${href.id}` : `name:${name.toLowerCase()}`;
    const seen = byClient.get(key) ?? { name, href: clientPath(href), amountCents: 0 };
    seen.amountCents += Math.max(0, Math.round(payment.amountCents));
    byClient.set(key, seen);
  }

  const all = [...byClient.entries()]
    .map(([key, client]) => ({ key, ...client }))
    .filter((client) => client.amountCents > 0)
    .sort(
      (left, right) =>
        right.amountCents - left.amountCents ||
        left.name.localeCompare(right.name) ||
        left.key.localeCompare(right.key),
    );
  const totalCents = all.reduce((sum, client) => sum + client.amountCents, 0);
  const rows: TopClientRow[] = all.slice(0, limit).map((client) => ({
    ...client,
    sharePercent: incomeSharePercent(client.amountCents, totalCents),
  }));

  return {
    rows,
    more: Math.max(0, all.length - rows.length),
    totalCents,
    empty: rows.length === 0,
    oneClient: rows.length === 1 && all.length === 1,
  };
}

/** The one sentence under the rows, from the top row alone. */
export function topClientSentence(
  facts: TopClientsFacts,
  currency: string | null,
  when: string,
): string | null {
  const top = facts.rows[0];
  if (!top) return null;
  const amount = formatMoney(top.amountCents / 100, currency);
  const total = formatMoney(facts.totalCents / 100, currency);
  // Exact halves and the floored share cannot claim "more than half".
  if (top.amountCents * 2 > facts.totalCents) {
    return TOP_CLIENTS.moreThanHalf(top.name, amount, total, when);
  }
  return TOP_CLIENTS.most(top.name, amount, total);
}
