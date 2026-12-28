import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { quoteListMonthRange } from "@/lib/quote-list";
import { quoteClosed } from "@/lib/quotes-words";
import { query, type Result } from "./result";

export type QuoteFactsData = {
  awaiting: Array<{ currency: string; cents: number }>;
  acceptedCents: number;
  acceptedCount: number;
  sentCount: number;
  draftCount: number;
  waitingQuotes: number;
  otherCurrencies: string[];
};

type Row = {
  id: string;
  status: string;
  currency: string | null;
  valid_until: string | null;
  sent_at: string | null;
  decided_at: string | null;
  answer_source: string | null;
  lines: Array<{ quantity: number | string; unit_price_cents: number | string }> | null;
};

/** Every quote fact for the list in one tenant-scoped read. */
export async function readQuoteFacts(
  supabase: SupabaseClient,
  tenantId: string,
  options: { today: string; timeZone: string; currency: string | null },
): Promise<Result<QuoteFactsData>> {
  const result = await query<Row[]>(() =>
    supabase
      .from("quotes")
      .select(
        "id, status, currency, valid_until, sent_at, decided_at, answer_source, lines:quote_lines(quantity, unit_price_cents)",
      )
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .limit(500),
  );
  if (!result.ok) return result;

  const range = quoteListMonthRange(options.today, options.timeZone);
  const startMs = Date.parse(range.startIso);
  const endMs = Date.parse(range.endIso);
  const inMonth = (instant: string | null): boolean => {
    if (!instant) return false;
    const time = Date.parse(instant);
    return !Number.isNaN(time) && time >= startMs && time < endMs;
  };
  const code = options.currency ? options.currency.toUpperCase() : null;
  let acceptedCents = 0;
  let acceptedCount = 0;
  let sentCount = 0;
  let draftCount = 0;
  let waitingQuotes = 0;
  let otherAccepted = new Set<string>();
  const awaiting = new Map<string, number>();

  for (const row of result.data) {
    const rowCode = (row.currency ?? "").trim().toUpperCase();
    const total = (row.lines ?? []).reduce((sum, line) => {
      const quantity = Number(line.quantity);
      const unit = Number(line.unit_price_cents);
      if (!Number.isFinite(quantity) || !Number.isFinite(unit)) return sum;
      return sum + Math.round(quantity * unit);
    }, 0);
    const status = row.status as "draft" | "sent" | "accepted" | "declined";
    if (status === "draft") {
      draftCount += 1;
      continue;
    }
    if (status === "sent" && !quoteClosed("sent", row.valid_until, options.today, null)) {
      waitingQuotes += 1;
      const current = awaiting.get(rowCode) ?? 0;
      awaiting.set(rowCode, current + total);
    }
    if (status === "accepted" && inMonth(row.decided_at)) {
      acceptedCount += 1;
      if (inMonth(row.sent_at)) sentCount += 1;
      if (rowCode !== code) {
        if (rowCode) otherAccepted = otherAccepted.add(rowCode);
        continue;
      }
      acceptedCents += total;
    } else if (status === "sent" && inMonth(row.sent_at)) {
      sentCount += 1;
    } else if (status === "declined" && inMonth(row.sent_at)) {
      sentCount += 1;
    }
  }

  return {
    ok: true,
    data: {
      awaiting: [...awaiting.entries()].map(([currency, cents]) => ({ currency, cents })),
      acceptedCents,
      acceptedCount,
      sentCount,
      draftCount,
      waitingQuotes,
      otherCurrencies: [...otherAccepted].toSorted(),
    },
  };
}
