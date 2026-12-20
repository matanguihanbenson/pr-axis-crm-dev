import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { STATUS_ORDER } from "@/features/appointment/schedule";
import type { Appointment, AppointmentStatus } from "./types";
import { dateInZone, zonedTimeToUtc } from "@/lib/booking";
import {
  SERVICES_EMPTY,
  SERVICE_NAME_TAKEN,
  SERVICE_NOT_FOUND,
  bestEarningWords,
  billedMoneyWords,
  bookingsWords,
  moneyWords,
  mostBookedWords,
  oneYearAgoDay,
  parseServicesAvailability,
  priceWords,
  serviceInvoiceWords,
  servicesBand,
  parsePriceToCents,
  type ServiceEarning,
  type ServiceInput,
  type ServiceRow,
  type ServiceSave,
  type ServicesPageData,
} from "@/lib/services-words";
import { escapeLikePattern } from "@/lib/utils/postgrest";
import { query, queryPage, type Result } from "./result";

/**
 * Services live in tenants.services as a JSON array of names. The column is
 * jsonb because the onboarding form writes it before the tenant has any
 * module tables, so the shape is kept to plain strings here.
 *
 * That list is a set of words. The priced catalog below is the `services` table:
 * one row per service, a price in whole cents and a length in minutes.
 */
export function parseServices(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === "string" && entry.trim() !== "");
}

async function readServices(
  client: SupabaseClient,
  tenantId: string,
): Promise<Result<string[]>> {
  const row = await query<{ services: unknown } | null>(() =>
    client.from("tenants").select("services").eq("id", tenantId).maybeSingle<{ services: unknown }>(),
  );
  if (!row.ok) return row;
  return { ok: true, data: parseServices(row.data?.services) };
}

export async function addTenantService(
  client: SupabaseClient,
  tenantId: string,
  name: string,
): Promise<Result<string[]>> {
  const current = await readServices(client, tenantId);
  if (!current.ok) return current;

  const trimmed = name.trim();
  if (current.data.some((service) => service.toLowerCase() === trimmed.toLowerCase())) {
    return { ok: true, data: current.data };
  }

  const next = [...current.data, trimmed];
  const saved = await query<null>(async () => {
    const { error } = await client
      .from("tenants")
      .update({ services: next, updated_at: new Date().toISOString() })
      .eq("id", tenantId);
    return { data: null, error };
  });
  if (!saved.ok) return saved;
  return { ok: true, data: next };
}

export async function removeTenantService(
  client: SupabaseClient,
  tenantId: string,
  name: string,
): Promise<Result<string[]>> {
  const current = await readServices(client, tenantId);
  if (!current.ok) return current;

  const next = current.data.filter((service) => service !== name);
  const saved = await query<null>(async () => {
    const { error } = await client
      .from("tenants")
      .update({ services: next, updated_at: new Date().toISOString() })
      .eq("id", tenantId);
    return { data: null, error };
  });
  if (!saved.ok) return saved;
  return { ok: true, data: next };
}

/**
 * The words and the price math live in lib/services-words.ts, with no database
 * call, so the dialog and this reader print the same sentence. They are passed
 * on here for the server callers that already import this file.
 */
export {
  SERVICES_EMPTY,
  SERVICE_NAME_TAKEN,
  SERVICE_NOT_FOUND,
  bestEarningWords,
  billedMoneyWords,
  bookingsWords,
  moneyWords,
  mostBookedWords,
  oneYearAgoDay,
  parsePriceToCents,
  priceWords,
  serviceInvoiceWords,
  servicesBand,
};
export type { ServiceEarning, ServiceInput, ServiceRow, ServiceSave, ServicesPageData };

type ServiceBooking = Pick<Appointment, "id" | "title" | "starts_at" | "booking_date" | "status">;
type Count = { count: number }[];

export const SERVICES_PER_PAGE = 50;

export type ServiceDetail = {
  statuses: Record<AppointmentStatus, number>;
  recent: ServiceBooking[];
};

type ServiceRowDb = Partial<Record<AppointmentStatus, Count>> & {
  year_bookings?: Count;
  month_completed?: Count;
  recent?: ServiceBooking[];
  created_at: string;
  updated_at: string;
  id: string;
  name: string;
  price_cents: number;
  length_minutes: number;
  description: string | null;
  is_active: boolean;
};

const SERVICE_SELECT = "id, name, price_cents, length_minutes, description, is_active, created_at, updated_at";

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

async function nameTaken(
  client: SupabaseClient,
  tenantId: string,
  name: string,
  exceptId?: string,
): Promise<Result<boolean>> {
  const found = await query<Array<{ id: string; name: string }>>(() =>
    client
      .from("services")
      .select("id, name")
      .eq("tenant_id", tenantId)
      .ilike("name", name.trim())
      .limit(10),
  );
  if (!found.ok) return found;
  return {
    ok: true,
    data: found.data.some(
      (row) => row.id !== exceptId && normalizeName(row.name) === normalizeName(name),
    ),
  };
}

export type ServiceChoice = { id: string; name: string; lengthMinutes: number };

export type ServiceExportRow = {
  id: string;
  name: string;
  priceCents: number;
  lengthMinutes: number;
  active: boolean;
  createdAt: string;
};

/** Every service for a spreadsheet download, in the same order as the screen. */
export async function listServicesForExport(
  client: SupabaseClient,
  tenantId: string,
): Promise<Result<ServiceExportRow[]>> {
  const pageSize = 1000;
  const rows: ServiceExportRow[] = [];
  let offset = 0;
  let total = Number.POSITIVE_INFINITY;
  while (rows.length < total) {
    const result = await queryPage<ServiceRowDb>(() =>
      client
        .from("services")
        .select(SERVICE_SELECT, { count: "exact" })
        .eq("tenant_id", tenantId)
        .order("is_active", { ascending: false })
        .order("name")
        .order("id")
        .range(offset, offset + pageSize - 1)
        .returns<ServiceRowDb[]>(),
    );
    if (!result.ok) return result;
    total = result.data.total;
    rows.push(
      ...result.data.rows.map((row) => ({
        id: row.id,
        name: row.name,
        priceCents: row.price_cents,
        lengthMinutes: row.length_minutes,
        active: row.is_active,
        createdAt: row.created_at,
      })),
    );
    if (result.data.rows.length < pageSize) break;
    offset += pageSize;
  }
  return { ok: true, data: rows };
}

/** The services this business still offers, for the visit form. */
export async function listActiveServices(
  client: SupabaseClient,
  tenantId: string,
): Promise<Result<ServiceChoice[]>> {
  const result = await query<Array<{ id: string; name: string; length_minutes: number }>>(() =>
    client
      .from("services")
      .select("id, name, length_minutes")
      .eq("tenant_id", tenantId)
      .eq("is_active", true)
      .order("name")
      .order("id"),
  );
  if (!result.ok) return result;
  return {
    ok: true,
    data: result.data.map((row) => ({
      id: row.id,
      name: row.name,
      lengthMinutes: row.length_minutes,
    })),
  };
}

export async function getServicesPage(
  client: SupabaseClient,
  tenantId: string,
  now: Date = new Date(),
  { page = 1, serviceId, bookingsEnabled = true, business, search, availability }: {
    page?: number;
    serviceId?: string;
    bookingsEnabled?: boolean;
    search?: string;
    availability?: string;
    business?: { timezone: string | null; currency_code: string | null };
  } = {},
): Promise<Result<ServicesPageData & { total: number; detail: ServiceDetail | null }>> {
  const queryText = (search ?? "").trim().slice(0, 80);
  const statusFilter = parseServicesAvailability(availability);
  if (!business) {
    const tenant = await query<{ timezone: string | null; currency_code: string | null } | null>(() =>
      client.from("tenants").select("timezone, currency_code").eq("id", tenantId).maybeSingle(),
    );
    if (!tenant.ok) return tenant;
    business = tenant.data ?? undefined;
  }
  const zone = business?.timezone ?? "UTC";
  const currency = business?.currency_code ?? null;
  const today = dateInZone(now, zone);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const start = `${year}-01-01`;
  const end = `${year + 1}-01-01`;
  const after = zonedTimeToUtc(start, "00:00", zone).toISOString();
  const before = zonedTimeToUtc(end, "00:00", zone).toISOString();
  const monthStart = `${today.slice(0, 7)}-01`;
  const monthEnd = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  const sinceDay = oneYearAgoDay(today);
  const monthAfter = zonedTimeToUtc(monthStart, "00:00", zone).toISOString();
  const monthBefore = zonedTimeToUtc(monthEnd, "00:00", zone).toISOString();
  // A date-only booking belongs to the business calendar without any UTC conversion.
  const period = `and(starts_at.gte.${after},starts_at.lt.${before}),and(starts_at.is.null,booking_date.gte.${start},booking_date.lt.${end})`;
  const monthPeriod = `and(starts_at.gte.${monthAfter},starts_at.lt.${monthBefore}),and(starts_at.is.null,booking_date.gte.${monthStart},booking_date.lt.${monthEnd})`;

  const fields = [SERVICE_SELECT];
  const relations: string[] = [];
  if (bookingsEnabled) {
    if (serviceId) {
      fields.push("recent:appointments(id,title,starts_at,booking_date,status)");
      fields.push(...STATUS_ORDER.map((status) => `${status}:appointments(count)`));
      relations.push("recent", ...STATUS_ORDER);
    } else {
      fields.push("year_bookings:appointments(count)");
      relations.push("year_bookings");
    }
    fields.push("month_completed:appointments(count)");
  }

  type MoneyRow = { service_id: string; money_cents: number | string };
  type InvoiceLineRow = {
    description: string;
    amount_cents: number | string;
    invoice:
      | { tenant_id: string; issue_date: string; state: string }
      | Array<{ tenant_id: string; issue_date: string; state: string }>
      | null;
  };
  const [result, moneyResult, allCount, invoiceLines] = await Promise.all([
    queryPage(() => {
      let request = client.from("services").select(fields.join(","), { count: "exact" }).eq("tenant_id", tenantId);
      for (const relation of relations) {
        request = request
          .eq(`${relation}.tenant_id`, tenantId)
          .eq(`${relation}.is_test`, false)
          .is(`${relation}.deleted_at`, null)
          .or(period, { referencedTable: relation });
        if (relation === "recent") {
          request = request.order("created_at", { referencedTable: relation, ascending: false })
            .order("id", { referencedTable: relation }).limit(5, { referencedTable: relation });
        } else if (relation !== "year_bookings") {
          request = request.eq(`${relation}.status`, relation);
        }
      }
      if (bookingsEnabled) {
        request = request
          .eq("month_completed.tenant_id", tenantId)
          .eq("month_completed.is_test", false)
          .is("month_completed.deleted_at", null)
          .eq("month_completed.status", "completed")
          .or(monthPeriod, { referencedTable: "month_completed" });
      }
      if (serviceId) {
        request = request.eq("id", serviceId);
      } else {
        if (statusFilter === "offered") request = request.eq("is_active", true);
        if (statusFilter === "inactive") request = request.eq("is_active", false);
        if (queryText) request = request.ilike("name", `%${escapeLikePattern(queryText)}%`);
      }
      const from = serviceId ? 0 : (page - 1) * SERVICES_PER_PAGE;
      return request
        .order("is_active", { ascending: false })
        .order("name").order("id")
        .range(from, serviceId ? 0 : from + SERVICES_PER_PAGE - 1)
        .returns<ServiceRowDb[]>();
    }),
    bookingsEnabled
      ? query<MoneyRow[]>(() =>
          client.rpc("services_booking_money", {
            p_tenant_id: tenantId,
            p_after: after,
            p_before: before,
            p_start_day: start,
            p_end_day: end,
          }),
        )
      : Promise.resolve({ ok: true as const, data: [] as MoneyRow[] }),
    query<number>(async () => {
      const { count, error } = await client
        .from("services")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId);
      return { data: count ?? 0, error };
    }),
    query<InvoiceLineRow[]>(() =>
      client
        .from("customer_invoice_lines")
        .select(
          "description, amount_cents, invoice:customer_invoices!inner(tenant_id, issue_date, state)",
        )
        .eq("tenant_id", tenantId)
        .eq("invoice.tenant_id", tenantId)
        .in("invoice.state", ["sent", "paid"])
        .gte("invoice.issue_date", sinceDay)
        .returns<InvoiceLineRow[]>(),
    ),
  ]);
  if (!result.ok) return result;
  if (!moneyResult.ok) return moneyResult;
  if (!allCount.ok) return allCount;
  if (!invoiceLines.ok) return invoiceLines;
  const moneyByService = new Map(
    moneyResult.data.map((row) => [row.service_id, Number(row.money_cents)]),
  );
  const invoiceByServiceName = new Map<string, { count: number; cents: number }>();
  let totalBilledCents = 0;
  for (const line of invoiceLines.data ?? []) {
    const invoice = Array.isArray(line.invoice) ? line.invoice[0] : line.invoice;
    if (!invoice || invoice.tenant_id !== tenantId) continue;
    if (invoice.state !== "sent" && invoice.state !== "paid") continue;
    if (invoice.issue_date < sinceDay) continue;
    const cents = Number(line.amount_cents);
    if (!Number.isFinite(cents) || cents < 0) continue;
    totalBilledCents += cents;
    const current = invoiceByServiceName.get(line.description) ?? { count: 0, cents: 0 };
    current.count += 1;
    current.cents += cents;
    invoiceByServiceName.set(line.description, current);
  }

  const first = result.data.rows[0];
  const detail = first && serviceId && bookingsEnabled ? {
    statuses: Object.fromEntries(STATUS_ORDER.map((status) => [status, first[status]?.[0]?.count ?? 0])) as Record<AppointmentStatus, number>,
    recent: first.recent ?? [],
  } : null;

  const rows: ServiceRow[] = result.data.rows.map((row) => {
    const bookings = detail
      ? Object.values(detail.statuses).reduce((sum, count) => sum + count, 0)
      : row.year_bookings?.[0]?.count ?? 0;
    const moneyCents = bookingsEnabled ? (moneyByService.get(row.id) ?? 0) : 0;
    const monthCompleted = bookingsEnabled ? (row.month_completed?.[0]?.count ?? 0) : 0;
    const billed = invoiceByServiceName.get(row.name) ?? { count: 0, cents: 0 };
    return {
      id: row.id,
      name: row.name,
      priceCents: row.price_cents,
      lengthMinutes: row.length_minutes,
      description: row.description,
      active: row.is_active,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      bookings,
      monthCompleted,
      moneyCents,
      bookingsWords: bookingsWords(bookings),
      moneyWords: moneyWords(moneyCents, currency),
      invoiceCount: billed.count,
      invoiceMoneyCents: billed.cents,
      invoiceMoneyWords: billedMoneyWords(billed.cents, currency),
      invoiceWords: serviceInvoiceWords(billed.count, billed.cents, currency),
    };
  });

  const unfiltered = !queryText && !statusFilter;
  const complete = !serviceId && unfiltered && result.data.total === rows.length;
  const mostBooked = complete
    ? rows.filter((row) => row.bookings > 0)
        .sort((a, b) => b.bookings - a.bookings || a.name.localeCompare(b.name))[0] ?? null
    : null;
  const topEarning = complete
    ? rows.filter((row) => row.invoiceMoneyCents > 0)
        .sort((a, b) => b.invoiceMoneyCents - a.invoiceMoneyCents || a.name.localeCompare(b.name))[0] ?? null
    : null;
  const bestEarning: ServiceEarning | null = topEarning
    ? { name: topEarning.name, invoiceMoneyCents: topEarning.invoiceMoneyCents }
    : null;
  const bestEarningLine = complete
    ? bestEarningWords(bestEarning, totalBilledCents)
    : totalBilledCents === 0
      ? bestEarningWords(null, 0)
      : "";

  return {
    ok: true,
    data: {
      rows, detail, total: result.data.total, allTotal: allCount.data, currency, mostBooked,
      bestEarning, bestEarningLine,
      band: complete
        ? servicesBand(rows, currency)
        : unfiltered
          ? `${result.data.total} services`
          : "",
    },
  };
}

function cleanInput(input: ServiceInput) {
  return {
    name: input.name.trim(),
    price_cents: input.priceCents,
    length_minutes: input.lengthMinutes,
    description: input.description?.trim() ? input.description.trim() : null,
    is_active: input.offered,
  };
}

export async function createService(
  client: SupabaseClient,
  tenantId: string,
  input: ServiceInput,
): Promise<Result<ServiceSave>> {
  const taken = await nameTaken(client, tenantId, input.name);
  if (!taken.ok) return taken;
  if (taken.data) return { ok: true, data: { saved: false, reason: "duplicate" } };

  const saved = await query<{ id: string } | null>(() =>
    client
      .from("services")
      .insert({ tenant_id: tenantId, ...cleanInput(input) })
      .select("id")
      .maybeSingle<{ id: string }>(),
  );
  if (!saved.ok) {
    // The unique index is the last word. A name that landed between the check
    // above and this insert is the same refusal, not a failure.
    const again = await nameTaken(client, tenantId, input.name);
    if (again.ok && again.data) return { ok: true, data: { saved: false, reason: "duplicate" } };
    return saved;
  }
  if (!saved.data) return { ok: true, data: { saved: false, reason: "duplicate" } };
  return { ok: true, data: { saved: true, id: saved.data.id } };
}

export async function updateService(
  client: SupabaseClient,
  tenantId: string,
  id: string,
  input: ServiceInput,
): Promise<Result<ServiceSave>> {
  const taken = await nameTaken(client, tenantId, input.name, id);
  if (!taken.ok) return taken;
  if (taken.data) return { ok: true, data: { saved: false, reason: "duplicate" } };

  const saved = await query<{ id: string } | null>(() =>
    client
      .from("services")
      .update({ ...cleanInput(input), updated_at: new Date().toISOString() })
      .eq("tenant_id", tenantId)
      .eq("id", id)
      .select("id")
      .maybeSingle<{ id: string }>(),
  );
  if (!saved.ok) return saved;
  if (!saved.data) return { ok: true, data: { saved: false, reason: "missing" } };
  return { ok: true, data: { saved: true, id: saved.data.id } };
}
