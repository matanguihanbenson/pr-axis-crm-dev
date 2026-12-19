import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { dateInZone, zonedTimeToUtc } from "@/lib/booking";
import { AppError } from "@/lib/errors";
import type { AppointmentStatus } from "./types";
import { query, type Result } from "./result";
import {
  VISITS_PAGE_SIZE,
  type VisitStatusFilter,
  type VisitsView,
} from "@/lib/visits-words";

export type VisitsFilter = {
  view: VisitsView;
  staffUserId: string | null;
  serviceId: string | null;
  contactId?: string | null;
  q: string;
  reportRange?: {
    from: string;
    to: string;
    startIso: string;
    endIso: string;
  } | null;
  /** Explicit status narrowing; omitted keeps the report range completed-only. */
  statusFilter?: VisitStatusFilter | null;
  pageSize?: number;
};

export type VisitListRow = {
  id: string;
  startsAt: string;
  contactId: string;
  contactName: string;
  companyId: string | null;
  companyName: string | null;
  title: string;
  serviceName: string | null;
  priceCents: number | null;
  status: AppointmentStatus;
  staffName: string | null;
};

export type VisitsSummary = {
  completed: number;
  upcoming: number;
  cancelled: number;
  valueCents: number;
};

export type VisitsPageData = {
  rows: VisitListRow[];
  /** Visits that are not cancelled in the filtered view. */
  count: number;
  totalCents: number;
  /** Cancelled visits in the filtered view, counted apart. */
  cancelled: number;
  /** Counts for the summary cards across the range and filters, apart from status. */
  summary: VisitsSummary;
  totalRows: number;
  /** The next or last visit moment in the filtered view, or null. */
  marker: string | null;
  hasAny: boolean;
  page: number;
  pageCount: number;
  currency: string | null;
  view: VisitsView;
  timeZone: string;
};

const RPC_RESULT = z.object({
  count: z.coerce.number().int().nonnegative(),
  totalCents: z.coerce.number().int().nonnegative(),
  cancelled: z.coerce.number().int().nonnegative(),
  summary: z.object({
    completed: z.coerce.number().int().nonnegative(),
    upcoming: z.coerce.number().int().nonnegative(),
    cancelled: z.coerce.number().int().nonnegative(),
    valueCents: z.coerce.number().int().nonnegative(),
  }),
  marker: z.string().nullable(),
  hasAny: z.boolean(),
  rows: z.array(
    z.object({
      id: z.uuid(),
      startsAt: z.string(),
      contactId: z.uuid(),
      contactName: z.string(),
      companyId: z.uuid().nullable(),
      companyName: z.string().nullable(),
      title: z.string(),
      serviceName: z.string().nullable(),
      priceCents: z.coerce.number().int().nullable(),
      status: z.enum(["booked", "confirmed", "completed", "no_show", "cancelled"]),
      staffName: z.string().nullable(),
    }),
  ),
});

export async function getVisitsPage(
  supabase: SupabaseClient,
  tenantId: string,
  timeZone: string,
  currency: string | null,
  filter: VisitsFilter,
  page: number,
  now = new Date(),
): Promise<Result<VisitsPageData>> {
  const today = dateInZone(now, timeZone);
  const todayStart = zonedTimeToUtc(today, "00:00", timeZone).toISOString();
  const pageSize = Math.min(100, Math.max(1, filter.pageSize ?? VISITS_PAGE_SIZE));
  const offset = (page - 1) * pageSize;

  const result = await query<unknown>(() =>
    supabase.rpc("visits_page", {
      p_tenant_id: tenantId,
      p_view: filter.view,
      p_today: todayStart,
      p_staff_user_id: filter.staffUserId,
      p_service_id: filter.serviceId,
      p_query: filter.q,
      p_limit: pageSize,
      p_offset: offset,
      p_range_start: filter.reportRange?.startIso ?? null,
      p_range_end: filter.reportRange?.endIso ?? null,
      p_range_from: filter.reportRange?.from ?? null,
      p_range_to: filter.reportRange?.to ?? null,
            p_status: filter.reportRange && filter.statusFilter === undefined ? "completed" : null,
      p_status_filter: filter.statusFilter ?? null,
      p_contact_id: filter.contactId ?? null,
    }),
  );
  if (!result.ok) return result;

  const parsed = RPC_RESULT.safeParse(result.data);
  if (!parsed.success) {
    return {
      ok: false,
      error: new AppError("CRM_DATA_FAILED", {
        detail: { reason: "visits_page returned an unexpected shape" },
      }),
    };
  }

  const data = parsed.data;
  const totalRows = data.count + data.cancelled;
  return {
    ok: true,
    data: {
      rows: data.rows,
      count: data.count,
      totalCents: data.totalCents,
      cancelled: data.cancelled,
      summary: data.summary,
      totalRows,
      marker: data.marker,
      hasAny: data.hasAny,
      page,
      pageCount: Math.max(1, Math.ceil(totalRows / pageSize)),
      currency,
      view: filter.view,
      timeZone,
    },
  };
}
