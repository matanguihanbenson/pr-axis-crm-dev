export const REPORT_CLIENT_LIMIT = 10;
export const REPORT_CLIENT_TOP = 5;

export const REPORT_CLIENT_EMPTY = {
  paid: "No paid invoices yet.",
  table: "No clients with invoices yet.",
} as const;

export type ReportClientRow = {
  id: string;
  name: string;
  href: string;
  paidCents: number;
  owedCents: number;
  invoiceCount: number;
};

export type ReportClientsData = {
  rows: ReportClientRow[];
  owing: ReportClientRow[];
  clientCount: number;
  paidTotalCents: number;
  topFiveSharePercent: number | null;
};

type PaidRow = { contactId: string | null; amountCents: number };
type OwedRow = { contactId: string | null; owedCents: number };
type CountRow = { contactId: string | null };

/**
 * Groups the invoice rows once, then sorts, caps and shares them here so the
 * page reads one small result instead of one query per client.
 */
export function buildReportClients(input: {
  paid: readonly PaidRow[];
  owed: readonly OwedRow[];
  invoices: readonly CountRow[];
  names: ReadonlyMap<string, string>;
}): ReportClientsData {
  const paidByClient = new Map<string, number>();
  const owedByClient = new Map<string, number>();
  const countByClient = new Map<string, number>();

  for (const row of input.paid) {
    if (!row.contactId) continue;
    paidByClient.set(row.contactId, (paidByClient.get(row.contactId) ?? 0) + row.amountCents);
  }
  for (const row of input.owed) {
    if (!row.contactId) continue;
    owedByClient.set(row.contactId, (owedByClient.get(row.contactId) ?? 0) + row.owedCents);
  }
  for (const row of input.invoices) {
    if (!row.contactId) continue;
    countByClient.set(row.contactId, (countByClient.get(row.contactId) ?? 0) + 1);
  }

  const ids = new Set<string>([
    ...paidByClient.keys(),
    ...owedByClient.keys(),
    ...countByClient.keys(),
  ]);
  const clients: ReportClientRow[] = [];
  for (const id of ids) {
    const name = input.names.get(id)?.trim();
    if (!name) continue;
    clients.push({
      id,
      name,
      href: `/contacts/${id}`,
      paidCents: paidByClient.get(id) ?? 0,
      owedCents: owedByClient.get(id) ?? 0,
      invoiceCount: countByClient.get(id) ?? 0,
    });
  }

  clients.sort(
    (left, right) =>
      right.paidCents - left.paidCents ||
      left.name.localeCompare(right.name) ||
      left.id.localeCompare(right.id),
  );

  const paidTotalCents = clients.reduce((sum, client) => sum + client.paidCents, 0);
  const topFivePaidCents = clients
    .slice(0, REPORT_CLIENT_TOP)
    .reduce((sum, client) => sum + client.paidCents, 0);

  const owing = clients
    .filter((client) => client.paidCents === 0 && client.owedCents > 0)
    .sort(
      (left, right) =>
        right.owedCents - left.owedCents ||
        left.name.localeCompare(right.name) ||
        left.id.localeCompare(right.id),
    );

  return {
    rows: clients.slice(0, REPORT_CLIENT_LIMIT),
    owing,
    clientCount: clients.length,
    paidTotalCents,
    topFiveSharePercent:
      paidTotalCents === 0 ? null : Math.round((topFivePaidCents / paidTotalCents) * 100),
  };
}

/** The line under the table, only when some clients do not fit. */
export function clientCapLine(shown: number, total: number): string | null {
  if (total <= shown) return null;
  return `Showing the top ${shown} of ${total} clients.`;
}

/** The share line above the table. */
export function clientShareLine(data: ReportClientsData): string {
  if (data.paidTotalCents === 0 || data.topFiveSharePercent === null) {
    return REPORT_CLIENT_EMPTY.paid;
  }
  return `The top ${REPORT_CLIENT_TOP} clients bring in ${data.topFiveSharePercent}% of your paid money.`;
}
