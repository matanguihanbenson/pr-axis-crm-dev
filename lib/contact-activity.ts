import { businessDayIn } from "@/lib/money-month";
import {
  QUOTE_STATUS,
  quoteTotalCents,
  quoteView,
  type QuoteAnswerSource,
  type QuoteStatus,
} from "@/lib/quotes-words";

/**
 * The plain words, sorting and 8-row limit for the contact page recent money
 * activity. Kept free of the database so the page, the screen and the tests
 * share one source.
 */

export const CONTACT_ACTIVITY_LIMIT = 8;

export const CONTACT_ACTIVITY_COPY = {
  title: "Recent money activity",
  description: "The newest invoices, payments and quotes for this person, newest first.",
  seeAll: "See all",
  empty: "No invoices, payments or quotes for this person yet.",
  quoteLine: (number: string, statusWords: string, title: string) => {
    const cleanTitle = title.trim();
    const start = `Quote ${number} ${statusWords.toLowerCase()}`;
    return cleanTitle ? `${start}: ${cleanTitle}` : start;
  },
} as const;

export type ContactActivityKind = "invoice" | "payment" | "quote";

export type ContactActivityEvent = {
  key: string;
  kind: ContactActivityKind;
  /** The moment it happened, as an ISO date and time, for sorting. */
  at: string;
  /** The business day it happened on, as YYYY-MM-DD, for display. */
  date: string;
  /** One short plain line. The amount sits beside it, not inside it. */
  line: string;
  amountCents: number;
  currency: string | null;
  href: string | null;
};

export type ContactActivityData = {
  rows: ContactActivityEvent[];
  hasMore: boolean;
  total: number;
};

export type ContactQuoteActivityOptions = {
  today: string;
  timeZone?: string;
  currency?: string | null;
};

type RawQuoteLine = {
  quantity?: unknown;
  unit_price_cents?: unknown;
};

type RawQuoteActivity = {
  id?: unknown;
  number?: unknown;
  title?: unknown;
  status?: unknown;
  valid_until?: unknown;
  answer_source?: unknown;
  created_at?: unknown;
  lines?: unknown;
};

function record(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function optionalText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text || null;
}

function dayText(value: unknown): string | null {
  const text = optionalText(value);
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  return Number.isFinite(Date.parse(`${text}T12:00:00.000Z`)) ? text : null;
}

function whole(value: unknown): number {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0;
}

function isQuoteStatus(value: string): value is QuoteStatus {
  return (Object.keys(QUOTE_STATUS) as string[]).includes(value);
}

function answerSourceOf(value: string | null): QuoteAnswerSource | null {
  return value === "owner" || value === "customer" ? value : null;
}

/**
 * Turn the small quote read into recent activity rows. The amount uses the
 * shared quote total helper and the status words use quoteView, so a quote
 * reads the same here as on the Quotes list.
 */
export function mapContactQuoteActivity(
  raw: unknown,
  options: ContactQuoteActivityOptions,
): ContactActivityEvent[] {
  const today = dayText(options.today) ?? new Date().toISOString().slice(0, 10);
  const timeZone = options.timeZone ?? "Asia/Manila";
  const currency = optionalText(options.currency);
  const list = Array.isArray(raw) ? raw : [];
  const events: ContactActivityEvent[] = [];

  for (const item of list) {
    const row = record(item) as RawQuoteActivity | null;
    if (!row) continue;
    const id = optionalText(row.id);
    const number = optionalText(row.number);
    const statusText = optionalText(row.status);
    const createdAt = optionalText(row.created_at);
    if (!id || !number || !statusText || !isQuoteStatus(statusText) || !createdAt) continue;
    const title = optionalText(row.title) ?? "";
    const validUntil = dayText(row.valid_until);
    const view = quoteView(
      statusText,
      validUntil,
      today,
      answerSourceOf(optionalText(row.answer_source)),
    );
    const lines = Array.isArray(row.lines) ? row.lines : [];
    const totalCents = quoteTotalCents(
      lines.flatMap((line) => {
        const parsed = record(line) as RawQuoteLine | null;
        if (!parsed) return [];
        const quantity = Number(parsed.quantity);
        const unitPriceCents = Number(parsed.unit_price_cents);
        if (!Number.isFinite(quantity) || !Number.isFinite(unitPriceCents)) return [];
        return [{ description: "", quantity, unitPriceCents }];
      }),
    );
    const date =
      businessDayIn(createdAt, timeZone) ?? dayText(createdAt) ?? createdAt.slice(0, 10);
    events.push({
      key: `quote:${id}`,
      kind: "quote",
      at: createdAt,
      date,
      line: CONTACT_ACTIVITY_COPY.quoteLine(number, view.statusWords, title),
      amountCents: whole(totalCents),
      currency: currency ?? null,
      href: `/quotes/${id}`,
    });
  }

  return events;
}

/**
 * Merge this person's invoice and payment rows (already read for the Money
 * block) with the newest quote rows, newest first, and keep at most eight.
 * Without money permission, nothing with an amount leaves this builder.
 */
export function buildContactActivity({
  invoiceEvents,
  quoteEvents,
  limit = CONTACT_ACTIVITY_LIMIT,
  canSeeMoney = true,
}: {
  invoiceEvents: readonly ContactActivityEvent[];
  quoteEvents: readonly ContactActivityEvent[];
  limit?: number;
  canSeeMoney?: boolean;
}): ContactActivityData {
  if (!canSeeMoney) return { rows: [], hasMore: false, total: 0 };
  const safeLimit = Math.max(
    1,
    Math.min(CONTACT_ACTIVITY_LIMIT, Math.trunc(Number.isFinite(limit) ? limit : CONTACT_ACTIVITY_LIMIT)),
  );
  const combined = [...invoiceEvents, ...quoteEvents];
  combined.sort((left, right) => {
    const leftAt = Date.parse(left.at);
    const rightAt = Date.parse(right.at);
    const gap = (Number.isNaN(rightAt) ? 0 : rightAt) - (Number.isNaN(leftAt) ? 0 : leftAt);
    if (gap !== 0) return gap;
    return right.key.localeCompare(left.key);
  });
  const rows = combined.slice(0, safeLimit);
  return {
    rows,
    hasMore: combined.length > rows.length,
    total: combined.length,
  };
}

export function contactActivityHref(contactId: string): string {
  return `/contacts/${contactId}?tab=activity`;
}
