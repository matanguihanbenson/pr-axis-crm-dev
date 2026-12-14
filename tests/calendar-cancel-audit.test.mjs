import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * A staff cancel of an appointment. Before the fix the status changed and no
 * audit row was written, so the read below found none and this test failed.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP calendar cancel audit: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
mock.module("@/lib/n8n/triggers", () => ({
  triggerAppointmentCancelled: async () => ({ ok: true }),
  triggerAppointmentConfirmed: async () => ({ ok: true }),
  triggerJobDone: async () => ({ ok: true }),
  triggerNoShow: async () => ({ ok: true }),
}));

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
let tenantId;
let userId;
let appointmentId;
let session;

const sessionModule = await import("@/lib/auth/session");
mock.module("@/lib/auth/session", () => ({
  ...sessionModule,
  getClientSession: async () => session,
}));

const supabaseModule = await import("@/lib/supabase/server");
mock.module("@/lib/supabase/server", () => ({
  ...supabaseModule,
  getServerSupabase: async () => service,
}));

const { setAppointmentStatusAction } = await import("@/app/(client)/calendar/actions");

beforeAll(async () => {
  const tenant = await service
    .from("tenants")
    .insert({
      business_name: `Cancel audit QA ${stamp}`,
      slug: `cancel-audit-qa-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-6)}4`,
      timezone: "UTC",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(tenant.error, null, String(tenant.error));
  tenantId = tenant.data.id;

  const contact = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name: "Cancel audit customer",
      phone: `+1555${String(stamp).slice(-6)}5`,
      source: "manual",
    })
    .select("id")
    .single();
  assert.equal(contact.error, null, String(contact.error));

  const startsAt = new Date(Date.now() + 3 * 24 * 60 * 60_000).toISOString();
  const appointment = await service
    .from("appointments")
    .insert({
      tenant_id: tenantId,
      contact_id: contact.data.id,
      title: "Booking: Cancel audit customer",
      starts_at: startsAt,
      ends_at: new Date(new Date(startsAt).getTime() + 30 * 60_000).toISOString(),
      status: "booked",
      is_test: false,
    })
    .select("id")
    .single();
  assert.equal(appointment.error, null, String(appointment.error));
  appointmentId = appointment.data.id;

  userId = crypto.randomUUID();
  session = {
    ok: true,
    data: {
      userId,
      role: "client_admin",
      tenant: { id: tenantId },
      profile: { role: "client_admin" },
    },
  };
});

afterAll(async () => {
  if (tenantId) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("a staff cancel writes the same audit row the customer link writes", async () => {
  const result = await setAppointmentStatusAction({ appointmentId, status: "cancelled" });
  assert.equal(result.error, null, String(result.error));

  const row = await service.from("appointments").select("status").eq("id", appointmentId).single();
  assert.equal(row.data.status, "cancelled");

  const audit = await db`
    select action, actor_id, actor_role, target_type, target_id, detail
    from public.audit_log
    where tenant_id = ${tenantId} and action = 'appointment.cancelled'`;
  assert.equal(audit.length, 1, "the cancel must leave one audit row");
  assert.equal(audit[0].actor_id, userId);
  assert.equal(audit[0].actor_role, "client_admin");
  assert.equal(audit[0].target_type, "appointment");
  assert.equal(audit[0].target_id, appointmentId);
  assert.equal(audit[0].detail.by, "staff");
});
