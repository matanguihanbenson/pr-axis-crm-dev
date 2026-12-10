import { afterAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

/**
 * SEC-001. A booking is open for active, onboarding and ready_for_review, and
 * closed for paused, offboarded and any status not on the list. The page
 * lookup and the booking write must both refuse a closed tenant and write no
 * row.
 */

mock.module("server-only", () => ({}));

const { isBookingOpen } = await import("@/lib/booking");
const { createPublicBooking, getPublicBookingTenant } = await import("@/lib/db/booking");

const open = ["active", "onboarding", "ready_for_review"];
const blocked = ["paused", "offboarded"];

test("the bookable statuses are open and the rest are closed", () => {
  for (const status of open) {
    assert.equal(isBookingOpen({ status }), true, `${status} is open`);
  }
  for (const status of blocked) {
    assert.equal(isBookingOpen({ status }), false, `${status} is closed`);
  }
  assert.equal(isBookingOpen({ status: "not_a_status" }), false, "an unknown status is closed");
});

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP booking open test: Supabase environment is not set.");
} else {
  const service = createClient(url, serviceKey, { auth: { persistSession: false } });
  const stamp = Date.now();
  const created = [];
  let sequence = 0;

  async function makeTenant(status) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        slug: `booking-open-${status}-${stamp}-${++sequence}`,
        business_name: `Booking open ${status}`,
        status,
        timezone: "UTC",
        booking_meeting_methods: [{ id: "phone", label: "Phone call", details: "" }],
      })
      .select("id, slug")
      .single();
    assert.equal(error, null, String(error));
    created.push(data.id);
    return data;
  }

  afterAll(async () => {
    if (created.length > 0) {
      await service.from("tenants").delete().in("id", created);
    }
  });

  test("a public booking page resolves for an open tenant and not for a closed one", async () => {
    for (const status of open) {
      const tenant = await makeTenant(status);
      assert.equal(
        (await getPublicBookingTenant(tenant.slug)).data?.id,
        tenant.id,
        `${status} has a public booking page`,
      );
    }
    for (const status of blocked) {
      const tenant = await makeTenant(status);
      assert.equal(
        (await getPublicBookingTenant(tenant.slug)).data,
        null,
        `${status} has no public booking page`,
      );
    }
  });

  test("a booking write for a paused tenant is refused and writes no row", async () => {
    const tenant = await makeTenant("paused");
    const result = await createPublicBooking({
      tenantId: tenant.id,
      name: "Refused booking",
      phone: "+15555550111",
      email: "refused-booking@example.com",
      startsAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      bookingDate: null,
      slotMinutes: 30,
      isTest: false,
      meetingMethod: { id: "phone", label: "Phone call", details: "" },
    });

    assert.equal(result.ok, false);
    assert.equal(result.ok ? null : result.error.detail.reason, "unavailable");

    const contacts = await service.from("contacts").select("id").eq("tenant_id", tenant.id);
    assert.equal(contacts.data?.length, 0, "no contact is created");
    const appointments = await service.from("appointments").select("id").eq("tenant_id", tenant.id);
    assert.equal(appointments.data?.length, 0, "no appointment is created");
  });
}
