import { afterAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP admin bookings gates: Supabase environment is not set.");
  process.exit(0);
}

const { countTenantWeekVisits } = await import("@/lib/db/admin-bookings");
const { weekRange } = await import("@/lib/utils/calendar-week");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const tenants = [];

async function createTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Admin bookings QA ${label}`,
      slug: `admin-bookings-qa-${stamp}-${label}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-6)}${label === "a" ? "1" : "2"}`,
      timezone: "UTC",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data;
}

async function createContact(tenantId, label) {
  const { data, error } = await service
    .from("contacts")
    .insert({ tenant_id: tenantId, name: `Admin bookings contact ${label}`, phone: `+1555${String(stamp).slice(-6)}${label}`, source: "manual" })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data;
}

async function createAppointment(tenantId, contactId, title, startsAt, deletedAt = null) {
  const { data, error } = await service
    .from("appointments")
    .insert({
      tenant_id: tenantId,
      contact_id: contactId,
      title,
      starts_at: startsAt,
      ends_at: new Date(new Date(startsAt).getTime() + 30 * 60_000).toISOString(),
      status: "booked",
      is_test: false,
      deleted_at: deletedAt,
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data;
}

afterAll(async () => {
  if (tenants.length > 0) await service.from("tenants").delete().in("id", tenants);
});

test("the admin week counts only the route tenant's live bookings, by status", async () => {
  const tenantA = await createTenant("a");
  const tenantB = await createTenant("b");
  const week = weekRange();
  const inside = new Date(new Date(week.from).getTime() + 24 * 60 * 60_000).toISOString();
  const outside = new Date(new Date(week.to).getTime() + 24 * 60 * 60_000).toISOString();

  const contactA = await createContact(tenantA.id, "a");
  const contactB = await createContact(tenantB.id, "b");

  await createAppointment(tenantA.id, contactA.id, "Booking: Inside A", inside);
  await createAppointment(tenantA.id, contactA.id, "Booking: Deleted A", inside, new Date().toISOString());
  await createAppointment(tenantA.id, contactA.id, "Booking: Outside A", outside);
  const otherTenant = await createAppointment(tenantB.id, contactB.id, "Booking: Inside B", inside);

  const result = await countTenantWeekVisits(tenantA.id, { from: week.from, to: week.to });

  assert.equal(result.ok, true, result.ok ? "" : result.error.code);
  assert.equal(result.data.total, 1, "one live booking in this tenant's week");
  assert.equal(result.data.byStatus.booked, 1);
  assert.equal(result.data.byStatus.cancelled, 0);
  assert.equal(result.data.byStatus.no_show, 0);

  const { count } = await service
    .from("appointments")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantB.id);
  assert.equal(count, 1, "the second tenant's booking must exist, or the scoping check passes for the wrong reason");
  assert.ok(otherTenant.id);
});
