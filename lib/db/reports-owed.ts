import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  averageLateDays,
  bandLabel,
  daysLateFor,
  owedBand,
  OWED_BANDS,
  type OwedBandKey,
} from "@/lib/report-owed";
import { query, type Result } from "./result";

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
