import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The action-level test mocks the audit writer. This gate runs the real
 * service-role audit RPC against the dev database, once from an Owner save and
 * once from a later admin save, and reads the rows through the direct
 * connection because audit_log is not granted to PostgREST clients.
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY,
 * SUPABASE_SERVICE_ROLE_KEY and DATABASE_URL in .env.local. It creates and
 * removes its own tenant.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP booking settings audit gate: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const stamp = Date.now();
const slug = `booking-audit-${stamp}`;
const ownerId = randomUUID();
const adminId = randomUUID();
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);

const OPEN_ALL_WEEK = Object.fromEntries(
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map((day) => [
    day,
    { closed: false, open: "09:00", close: "17:00" },
  ]),
);

let tenantId;
let ownerSession;

const sessionModule = await import("@/lib/auth/session");
mock.module("@/lib/auth/session", () => ({
  ...sessionModule,
  getClientSession: async () => ownerSession,
}));

const adminContextModule = await import("@/lib/auth/admin-context");
mock.module("@/lib/auth/admin-context", () => ({
  ...adminContextModule,
  requireAdminContext: async () => ({
    session: {
      userId: adminId,
      email: "booking-audit-admin@example.com",
      profile: { role: "praxis_admin" },
    },
    supabase: service,
  }),
}));

const { saveBookingSettingsAction } = await import("@/app/(client)/booking/actions");
const { saveBookingCapacitySettings } = await import("@/app/(admin)/admin/clients/actions");

const EMPTY_SETTINGS_STATE = { error: null, notice: null, fields: {} };
const PHONE_METHODS = [{ id: "phone", label: "Phone call", details: "" }];

function form(values) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, String(value));
  return data;
}

async function auditRows() {
  return db`
    select action, tenant_id, actor_id, actor_role, target_type, target_id, detail
    from public.audit_log
    where tenant_id = ${tenantId} and action = 'tenant.booking_capacity_updated'
    order by created_at asc, id asc
  `;
}

beforeAll(async () => {
  const created = await service
    .from("tenants")
    .insert({
      slug,
      business_name: "Booking settings audit gate",
      status: "active",
      timezone: "UTC",
      business_hours: OPEN_ALL_WEEK,
      booking_slot_minutes: 30,
      booking_max_per_hour: 1,
      booking_max_per_day: null,
      booking_meeting_methods: PHONE_METHODS,
    })
    .select("id")
    .single();
  assert.equal(created.error, null, String(created.error));
  tenantId = created.data.id;

  ownerSession = {
    ok: true,
    data: {
      userId: ownerId,
      role: "client_admin",
      tenant: {
        id: tenantId,
        business_hours: OPEN_ALL_WEEK,
        booking_slot_minutes: 30,
        booking_max_per_hour: 1,
        booking_max_per_day: null,
        booking_window_start: null,
        booking_window_end: null,
        booking_meeting_methods: PHONE_METHODS,
        booking_intro: "",
      },
      profile: { role: "client_admin", tenant_id: tenantId },
    },
  };
});

afterAll(async () => {
  if (tenantId) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await db`delete from public.health_events where tenant_id = ${tenantId}`;
    await db`delete from public.tenants where id = ${tenantId}`;
  }
  await db.close();
});

test("an Owner save and a later admin save each write their real audit row", async () => {
  const owner = await saveBookingSettingsAction(
    EMPTY_SETTINGS_STATE,
    form({
      slotMinutes: "60",
      maxPerHour: "5",
      phone_enabled: "on",
      maxPerDay: "3",
      windowStart: "09:00",
      windowEnd: "16:00",
    }),
  );
  assert.equal(owner.error, null, String(owner.error));
  assert.equal(owner.notice, "Your settings are saved.");

  const afterOwner = await auditRows();
  assert.equal(afterOwner.length, 1, "the Owner save writes exactly one audit row");
  assert.equal(afterOwner[0].tenant_id, tenantId);
  assert.equal(afterOwner[0].actor_id, ownerId);
  assert.equal(afterOwner[0].actor_role, "client_admin");
  assert.equal(afterOwner[0].target_type, "tenant");
  assert.equal(afterOwner[0].target_id, tenantId);
  assert.deepEqual(afterOwner[0].detail, {
    before: {
      slotMinutes: 30,
      maxPerHour: 1,
      maxPerDay: null,
      windowStart: null,
      windowEnd: null,
      meetingMethods: PHONE_METHODS,
      intro: "",
    },
    after: {
      slotMinutes: 60,
      maxPerHour: 5,
      maxPerDay: 3,
      windowStart: "09:00",
      windowEnd: "16:00",
      meetingMethods: PHONE_METHODS,
      intro: "",
    },
    source: "client",
  });

  const admin = await saveBookingCapacitySettings(
    EMPTY_SETTINGS_STATE,
    form({
      tenantId,
      slotMinutes: "30",
      maxPerHour: "2",
      phone_enabled: "on",
      maxPerDay: "4",
      windowStart: "10:00",
      windowEnd: "15:00",
    }),
  );
  assert.equal(admin.error, null, String(admin.error));
  assert.equal(admin.notice, "Booking settings saved.");

  const afterAdmin = await auditRows();
  assert.equal(afterAdmin.length, 2, "the later admin save adds one row");
  assert.equal(afterAdmin[1].actor_id, adminId);
  assert.equal(afterAdmin[1].actor_role, "praxis_admin");
  assert.equal(afterAdmin[1].target_type, "tenant");
  assert.equal(afterAdmin[1].target_id, tenantId);
  assert.deepEqual(afterAdmin[1].detail, {
    before: {
      slotMinutes: 60,
      maxPerHour: 5,
      maxPerDay: 3,
      windowStart: "09:00",
      windowEnd: "16:00",
      meetingMethods: PHONE_METHODS,
      intro: "",
    },
    after: {
      slotMinutes: 30,
      maxPerHour: 2,
      maxPerDay: 4,
      windowStart: "10:00",
      windowEnd: "15:00",
      meetingMethods: PHONE_METHODS,
      intro: "",
    },
    source: "admin",
  });

  const { data: stored, error } = await service
    .from("tenants")
    .select(
      "booking_slot_minutes, booking_max_per_hour, booking_max_per_day, booking_window_start, booking_window_end, booking_meeting_methods, booking_intro",
    )
    .eq("id", tenantId)
    .single();
  assert.equal(error, null, String(error));
  assert.deepEqual(stored, {
    booking_slot_minutes: 30,
    booking_max_per_hour: 2,
    booking_max_per_day: 4,
    booking_window_start: "10:00:00",
    booking_window_end: "15:00:00",
    booking_meeting_methods: PHONE_METHODS,
    booking_intro: "",
  });
});
