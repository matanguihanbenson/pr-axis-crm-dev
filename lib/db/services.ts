import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { dateInZone, zonedTimeToUtc } from "@/lib/booking";
import {
  SERVICES_EMPTY,
  SERVICE_NAME_TAKEN,
  SERVICE_NOT_FOUND,
  bookingsWords,
  moneyWords,
  mostBookedWords,
  priceWords,
  servicesBand,
  parsePriceToCents,
  type ServiceInput,
  type ServiceRow,
  type ServiceSave,
  type ServicesPageData,
} from "@/lib/services-words";
import { query, type Result } from "./result";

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
  bookingsWords,
  moneyWords,
  mostBookedWords,
  parsePriceToCents,
  priceWords,
  servicesBand,
};
export type { ServiceInput, ServiceRow, ServiceSave, ServicesPageData };

type ServiceRowDb = {
  id: string;
  name: string;
  price_cents: number;
  length_minutes: number;
  description: string | null;
  is_active: boolean;
};

const SERVICE_SELECT = "id, name, price_cents, length_minutes, description, is_active";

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

/**
 * Every service this business has, offered or not, with the bookings each one
 * brought in this year. The year is the business's own, so a job done late on
 * 31 December counts in the year the owner calls it.
 */
export async function getServicesPage(
  client: SupabaseClient,
  tenantId: string,
  now: Date = new Date(),
): Promise<Result<ServicesPageData>> {
  const tenant = await query<{ timezone: string | null; currency_code: string | null } | null>(
    () =>
      client
        .from("tenants")
        .select("timezone, currency_code")
        .eq("id", tenantId)
        .maybeSingle<{ timezone: string | null; currency_code: string | null }>(),
  );
  if (!tenant.ok) return tenant;
  const zone = tenant.data?.timezone ?? "UTC";
  const currency = tenant.data?.currency_code ?? null;

  const services = await query<ServiceRowDb[]>(() =>
    client
      .from("services")
      .select(SERVICE_SELECT)
      .eq("tenant_id", tenantId)
      .order("is_active", { ascending: false })
      .order("name"),
  );
  if (!services.ok) return services;

  const year = Number(dateInZone(now, zone).slice(0, 4));
  const startIso = zonedTimeToUtc(`${year}-01-01`, "00:00", zone).toISOString();
  const nextIso = zonedTimeToUtc(`${year + 1}-01-01`, "00:00", zone).toISOString();
  const startDate = `${year}-01-01`;
  const nextDate = `${year + 1}-01-01`;

  const timed = await query<Array<{ service_id: string }>>(() =>
    client
      .from("appointments")
      .select("service_id")
      .eq("tenant_id", tenantId)
      .not("service_id", "is", null)
      .eq("is_test", false)
      .is("deleted_at", null)
      .gte("starts_at", startIso)
      .lt("starts_at", nextIso),
  );
  if (!timed.ok) return timed;

  // An appointment may hold only a booking date, with no time yet.
  const dated = await query<Array<{ service_id: string }>>(() =>
    client
      .from("appointments")
      .select("service_id")
      .eq("tenant_id", tenantId)
      .not("service_id", "is", null)
      .eq("is_test", false)
      .is("deleted_at", null)
      .is("starts_at", null)
      .gte("booking_date", startDate)
      .lt("booking_date", nextDate),
  );
  if (!dated.ok) return dated;

  const counts = new Map<string, number>();
  for (const row of [...timed.data, ...dated.data]) {
    counts.set(row.service_id, (counts.get(row.service_id) ?? 0) + 1);
  }

  const rows: ServiceRow[] = services.data.map((row) => {
    const bookings = counts.get(row.id) ?? 0;
    const moneyCents = bookings * row.price_cents;
    return {
      id: row.id,
      name: row.name,
      priceCents: row.price_cents,
      lengthMinutes: row.length_minutes,
      description: row.description,
      active: row.is_active,
      bookings,
      moneyCents,
      bookingsWords: bookingsWords(bookings),
      moneyWords: moneyWords(moneyCents, currency),
    };
  });

  const mostBooked =
    rows
      .filter((row) => row.bookings > 0)
      .sort((a, b) => b.bookings - a.bookings || a.name.localeCompare(b.name))[0] ?? null;

  return {
    ok: true,
    data: { rows, band: servicesBand(rows, currency), mostBooked, currency },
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
