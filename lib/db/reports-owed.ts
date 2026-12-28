import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  averageLateDays,
  bandLabel,
  daysLateFor,
  owedAgeLabel,
  owedBand,
  OWED_AGE_BANDS,
  OWED_BANDS,
  type OwedAgeBandKey,
  type OwedBandKey,
} from "@/lib/report-owed";
import { query, type Result } from "./result";
import { invoiceLateBand, type InvoiceLateFilter } from "@/lib/invoice-list";
import { invoiceOverdueDays } from "@/lib/invoice-words";
import { receivedOnly } from "./payment-refunds";

export const OWED_PAGE_SIZE = 25;
export const OWED_MAX_ROWS = 500;

type RawBand = { band: string; count: number | string; owedCents: number | string };
type RawRow = {
  id: string;
  number: string;
  name: string | null;
  dueDate: string | null;
  anchor: string;
  daysLate: number | string;
  owedCents: number | string;
};
type RawOwed = {
  count: number | string;
  owedCents: number | string;
  lateCents: number | string;
  lateCount: number | string;
  lateDaysTotal: number | string;
  bands: RawBand[];
  rows: RawRow[];
};

export type ReportOwedRow = {
  id: string;
  number: string;
  name: string | null;
  href: string;
  dueDate: string | null;
  daysLate: number;
  owedCents: number;
};

export type ReportOwedBand = {
  key: OwedBandKey;
  label: string;
  count: number;
  owedCents: number;
};

export type ReportOwedData = {
  count: number;
  owedCents: number;
  lateCents: number;
  lateCount: number;
  averageLateDays: number | null;
  bands: ReportOwedBand[];
  rows: ReportOwedRow[];
  shown: number;
  hasMore: boolean;
};

function whole(value: number | string | null | undefined): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? Math.round(amount) : 0;
}

function bandKey(value: string): OwedBandKey {
  return OWED_BANDS.some((band) => band.key === value) ? (value as OwedBandKey) : "not_due";
}

export type OldestOwedInvoice = {
  client: string | null;
  owedCents: number;
  daysLate: number;
};

/**
 * The one oldest late invoice: the smallest due day among sent invoices with a
 * balance. Its days late come from the same lateness rule the rows use.
 */
export async function getOldestOwedInvoice(
  supabase: SupabaseClient,
  tenantId: string,
  options: { today: string },
): Promise<Result<OldestOwedInvoice | null>> {
  const rows = await query<Array<{
    total_cents: number | string;
    due_date: string;
    contact: { name: string | null } | Array<{ name: string | null }> | null;
    payments: Array<{ amount_cents: number | string; refunded_at: string | null }> | null;
  }>>(() =>
    supabase
      .from("customer_invoices")
      .select(
        "total_cents, due_date, contact:contacts(name), payments:customer_invoice_payments(amount_cents, refunded_at)",
      )
      .eq("tenant_id", tenantId)
      .eq("state", "sent")
      .lt("due_date", options.today)
      .order("due_date", { ascending: true })
      .limit(10)
      .returns<Array<{
        total_cents: number | string;
        due_date: string;
        contact: { name: string | null } | Array<{ name: string | null }> | null;
        payments: Array<{ amount_cents: number | string; refunded_at: string | null }> | null;
      }>>(),
  );
  if (!rows.ok) return rows;
  for (const row of rows.data) {
    // A refunded payment is money that came back, so it is not paid money here.
    const paid = receivedOnly(row.payments).reduce((sum, payment) => {
      const amount = Number(payment.amount_cents);
      return Number.isFinite(amount) && amount > 0 ? sum + Math.round(amount) : sum;
    }, 0);
    const owed = Math.max(Math.round(Number(row.total_cents) || 0) - paid, 0);
    if (owed <= 0) continue;
    const contact = Array.isArray(row.contact) ? (row.contact[0] ?? null) : row.contact;
    return {
      ok: true,
      data: {
        client: contact?.name?.trim() || null,
        owedCents: owed,
        daysLate: invoiceOverdueDays(options.today, row.due_date) ?? 0,
      },
    };
  }
  return { ok: true, data: null };
}

export type ReportOwedAgeBand = {
  key: OwedAgeBandKey;
  label: string;
  count: number;
  owedCents: number;
};

export type ReportOwedAge = {
  owedCents: number;
  count: number;
  oldestDaysLate: number;
  bands: ReportOwedAgeBand[];
};

type RawOwedAge = {
  owedCents: number | string;
  count: number | string;
  oldestDaysLate: number | string;
  bands: RawBand[];
};

/** The age block: one read, three buckets, and the oldest days late. */
export async function getReportOwedAge(
  supabase: SupabaseClient,
  tenantId: string,
  options: { today: string },
): Promise<Result<ReportOwedAge>> {
  const result = await query<RawOwedAge>(() =>
    supabase
      .rpc("customer_invoices_owed_by_age", {
        p_tenant_id: tenantId,
        p_today: options.today,
      })
      .single<RawOwedAge>(),
  );
  if (!result.ok) return result;

  const raw = result.data;
  const totals = new Map<OwedAgeBandKey, { count: number; owedCents: number }>();
  for (const band of raw.bands ?? []) {
    if (!OWED_AGE_BANDS.some((entry) => entry.key === band.band)) continue;
    totals.set(band.band as OwedAgeBandKey, {
      count: whole(band.count),
      owedCents: whole(band.owedCents),
    });
  }
  return {
    ok: true,
    data: {
      owedCents: whole(raw.owedCents),
      count: whole(raw.count),
      oldestDaysLate: whole(raw.oldestDaysLate),
      bands: OWED_AGE_BANDS.map((band) => ({
        key: band.key,
        label: owedAgeLabel(band.key),
        count: totals.get(band.key)?.count ?? 0,
        owedCents: totals.get(band.key)?.owedCents ?? 0,
      })),
    },
  };
}

/**
 * The count and amount owed for one Invoices age filter. It reads the same
 * age function the Reports block uses, so the list line and the block agree.
 */
export async function getInvoiceLateBandSummary(
  supabase: SupabaseClient,
  tenantId: string,
  filter: InvoiceLateFilter,
  options: { today: string },
): Promise<Result<{ count: number; owedCents: number }>> {
  const age = await getReportOwedAge(supabase, tenantId, options);
  if (!age.ok) return age;
  const key = invoiceLateBand(filter);
  const band = age.data.bands.find((entry) => entry.key === key);
  return { ok: true, data: { count: band?.count ?? 0, owedCents: band?.owedCents ?? 0 } };
}

/**
 * The Owed to you report in one call. `reports_owed` filters by the business,
 * keeps sent invoices with a balance, ages each one by its due date in the
 * business day, and returns the band totals with one page of rows. The page
 * grows the limit by 25 for Show more, the same way Activity does, and never
 * loads more than the cap.
 */
export async function getReportOwed(
  supabase: SupabaseClient,
  tenantId: string,
  options: { today: string; limit?: number },
): Promise<Result<ReportOwedData>> {
  const limit = Math.min(
    OWED_MAX_ROWS,
    Math.max(OWED_PAGE_SIZE, Math.ceil((options.limit ?? OWED_PAGE_SIZE) / OWED_PAGE_SIZE) * OWED_PAGE_SIZE),
  );

  const result = await query<RawOwed>(() =>
    supabase
      .rpc("reports_owed", {
        p_tenant: tenantId,
        p_today: options.today,
        p_limit: limit,
        p_offset: 0,
      })
      .single<RawOwed>(),
  );
  if (!result.ok) return result;

  const raw = result.data;
  const bandTotals = new Map<OwedBandKey, { count: number; owedCents: number }>();
  for (const band of raw.bands ?? []) {
    bandTotals.set(bandKey(band.band), {
      count: whole(band.count),
      owedCents: whole(band.owedCents),
    });
  }
  const bands: ReportOwedBand[] = OWED_BANDS.map((band) => ({
    key: band.key,
    label: bandLabel(band.key),
    count: bandTotals.get(band.key)?.count ?? 0,
    owedCents: bandTotals.get(band.key)?.owedCents ?? 0,
  }));

  const rows: ReportOwedRow[] = (raw.rows ?? []).map((row) => {
    const daysLate = daysLateFor(row.anchor, options.today);
    return {
      id: row.id,
      number: row.number,
      name: row.name,
      href: `/invoices/${row.id}`,
      dueDate: row.dueDate,
      daysLate,
      owedCents: whole(row.owedCents),
    };
  });

  const count = whole(raw.count);
  return {
    ok: true,
    data: {
      count,
      owedCents: whole(raw.owedCents),
      lateCents: whole(raw.lateCents),
      lateCount: whole(raw.lateCount),
      averageLateDays: averageLateDays(whole(raw.lateDaysTotal), whole(raw.lateCount)),
      bands,
      rows,
      shown: rows.length,
      hasMore: count > rows.length,
    },
  };
}
