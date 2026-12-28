export type PaymentView = "all" | "this-month" | "last-month" | "by-client";

export const PAYMENT_VIEWS: readonly PaymentView[] = ["all", "this-month", "last-month", "by-client"];

export const PAYMENT_VIEW_LABEL: Record<PaymentView, string> = {
  all: "All payments",
  "this-month": "This month",
  "last-month": "Last month",
  "by-client": "By client",
};

export type PaymentOrder = "newest" | "biggest";

export const PAYMENT_ORDERS: readonly PaymentOrder[] = ["newest", "biggest"];

export const PAYMENT_ORDER_LABEL: Record<PaymentOrder, string> = {
  newest: "Newest first",
  biggest: "Biggest first",
};

export const PAYMENT_VIEW_EMPTY: Record<PaymentView, string> = {
  all: "No payment has come in yet.",
  "this-month": "No payment has come in this month. Clear the filter to see them all.",
  "last-month": "No payment came in last month. Clear the filter to see them all.",
  "by-client": "No client has paid in the last 90 days. Clear the filter to see them all.",
};

export function paymentView(value: unknown, range: string | null): PaymentView {
  if (value === "by-client") return "by-client";
  if (value === "last-month") return "last-month";
  if (value === "this-month" || range === "month") return "this-month";
  return "all";
}

export function paymentOrder(value: unknown): PaymentOrder {
  return value === "biggest" ? "biggest" : "newest";
}

export function paymentViewHref({
  q,
  view,
  order,
  contactId,
}: {
  q?: string | null;
  view?: PaymentView;
  order?: PaymentOrder;
  contactId?: string | null;
}): string {
  const search = new URLSearchParams();
  if (q?.trim()) search.set("q", q.trim());
  if (contactId?.trim()) search.set("contact", contactId.trim());
  if (view === "this-month") search.set("range", "month");
  if (view === "last-month") search.set("range", "last-month");
  if (view === "by-client") search.set("view", "by-client");
  if (order === "biggest") search.set("order", "biggest");
  const query = search.toString();
  return query ? `/payments?${query}` : "/payments";
}

/** "18 payments, $6,400 received in this month." */
export function paymentViewCountWords(input: {
  count: number;
  moneyWords: string;
  view: PaymentView;
}): string {
  if (input.count === 0) return "No payment has come in yet.";
  const when =
    input.view === "this-month" ? "in this month" : input.view === "last-month" ? "last month" : "in all";
  const payments = input.count === 1 ? "1 payment" : `${input.count} payments`;
  return `${payments}, ${input.moneyWords} received ${when}.`;
}

/** "Invoices in EUR are not counted." */
export function paymentOtherCurrencyWords(codes: readonly string[]): string | null {
  if (codes.length === 0) return null;
  if (codes.length === 1) return `Invoices in ${codes[0]} are not counted.`;
  return `Invoices in ${codes.slice(0, -1).join(", ")} and ${codes.at(-1)} are not counted.`;
}

/** "4 payments, $1,200" for one client in the by-client list. */
export function clientPaymentsWords(count: number, moneyWords: string): string {
  return `${count === 1 ? "1 payment" : `${count} payments`}, ${moneyWords}`;
}
