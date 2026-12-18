import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * What a business sells and what it charges. One row per service in this
 * business, a price in whole cents, a length in minutes, and the bookings the
 * service brought in this year. Neither another business nor an admin reads a
 * service.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP services test: Supabase environment is not set.");
} else {
  const {
    SERVICES_EMPTY,
    SERVICE_NAME_TAKEN,
    createService,
    getServicesPage,
    mostBookedWords,
    parsePriceToCents,
    priceWords,
    servicesBand,
    updateService,
  } = await import("@/lib/db/services");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const NOW = new Date("2026-12-14T04:00:00Z");
  const tenants = [];
  const users = [];
  let tenantA;
  let tenantB;
  let clientA;
  let clientB;
  let adminClient;
  let tuneUpA;
  let chainFixA;
  let oldTuneA;
  let tuneUpB;
  let contactA;
  let contactB;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Services QA ${label} ${stamp}`,
        slug: `services-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "Asia/Manila",
        currency_code: "USD",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function makeUser(tenantId, label) {
    const email = `services-${label}-${stamp}@example.com`;
    const password = `Services-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    if (tenantId) {
      const member = await service
        .from("tenant_members")
        .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
      assert.equal(member.error, null, String(member.error));
      const profile = await service
        .from("profiles")
        .update({ tenant_id: tenantId, active_tenant_id: tenantId })
        .eq("id", created.data.user.id);
      assert.equal(profile.error, null, String(profile.error));
    } else {
      const profile = await service
        .from("profiles")
        .update({ role: "praxis_admin" })
        .eq("id", created.data.user.id);
      assert.equal(profile.error, null, String(profile.error));
    }
    const signed = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await signed.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, String(signIn.error));
    return signed;
  }

  async function addBooking(tenantId, contactId, serviceId, startsAt, extra = {}) {
    const ends = new Date(new Date(startsAt).getTime() + 60 * 60 * 1000).toISOString();
    const { error } = await service.from("appointments").insert({
      tenant_id: tenantId,
      contact_id: contactId,
      service_id: serviceId,
      title: "Services QA booking",
      starts_at: startsAt,
      ends_at: ends,
      status: "completed",
      ...extra,
    });
    assert.equal(error, null, String(error));
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    clientA = await makeUser(tenantA, "a");
    clientB = await makeUser(tenantB, "b");
    adminClient = await makeUser(null, "admin");

    const tuneUp = await createService(clientA, tenantA, {
      name: `Bike tune-up ${stamp}`,
      priceCents: 6500,
      lengthMinutes: 180,
      description: "Gears, brakes and a clean.",
      offered: true,
    });
    assert.equal(tuneUp.ok, true, JSON.stringify(tuneUp));
    tuneUpA = tuneUp.data.id;

    const chain = await createService(clientA, tenantA, {
      name: `Chain fix ${stamp}`,
      priceCents: 2500,
      lengthMinutes: 30,
      description: null,
      offered: true,
    });
    assert.equal(chain.ok, true, JSON.stringify(chain));
    chainFixA = chain.data.id;

    const old = await createService(clientA, tenantA, {
      name: `Old tune ${stamp}`,
      priceCents: 18000,
      lengthMinutes: 60,
      description: "The full strip and rebuild.",
      offered: false,
    });
    assert.equal(old.ok, true, JSON.stringify(old));
    oldTuneA = old.data.id;

    const foreign = await createService(clientB, tenantB, {
      name: `Foreign service ${stamp}`,
      priceCents: 9900,
      lengthMinutes: 45,
      description: null,
      offered: true,
    });
    assert.equal(foreign.ok, true, JSON.stringify(foreign));
    tuneUpB = foreign.data.id;

    const personA = await service
      .from("contacts")
      .insert({
        tenant_id: tenantA,
        name: `Services Person ${stamp}`,
        phone: `+1677${String(stamp).slice(-6)}`,
        source: "manual",
      })
      .select("id")
      .single();
    assert.equal(personA.error, null, String(personA.error));
    contactA = personA.data.id;
    const personB = await service
      .from("contacts")
      .insert({
        tenant_id: tenantB,
        name: `Services Person B ${stamp}`,
        phone: `+1677${String(stamp).slice(-5)}9`,
        source: "manual",
      })
      .select("id")
      .single();
    assert.equal(personB.error, null, String(personB.error));
    contactB = personB.data.id;

    // Two real bookings this year, one test booking and one last year that the
    // count must not include.
    await addBooking(tenantA, contactA, tuneUpA, "2026-03-04T01:00:00Z");
    await addBooking(tenantA, contactA, tuneUpA, "2026-11-20T02:00:00Z");
    await addBooking(tenantA, contactA, tuneUpA, "2026-05-05T02:00:00Z", { is_test: true });
    await addBooking(tenantA, contactA, tuneUpA, "2025-11-20T02:00:00Z");
  });

  afterAll(async () => {
    if (clientA) await clientA.auth.signOut();
    if (clientB) await clientB.auth.signOut();
    if (adminClient) await adminClient.auth.signOut();
    for (const id of tenants) {
      await service.from("appointments").delete().eq("tenant_id", id);
      await service.from("services").delete().eq("tenant_id", id);
      await service.from("contacts").delete().eq("tenant_id", id);
    }
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("a business reads only its own services", async () => {
    const pageA = await getServicesPage(clientA, tenantA, NOW);
    assert.equal(pageA.ok, true, JSON.stringify(pageA));
    if (!pageA.ok) return;
    const namesA = pageA.data.rows.map((row) => row.name).sort();
    assert.deepEqual(namesA, [
      `Bike tune-up ${stamp}`,
      `Chain fix ${stamp}`,
      `Old tune ${stamp}`,
    ]);

    const pageB = await getServicesPage(clientB, tenantB, NOW);
    assert.equal(pageB.ok, true, JSON.stringify(pageB));
    if (!pageB.ok) return;
    assert.deepEqual(
      pageB.data.rows.map((row) => row.name),
      [`Foreign service ${stamp}`],
    );
  });

  test("a price is stored and read back in whole cents", async () => {
    assert.equal(parsePriceToCents("25.00"), 2500);
    assert.equal(parsePriceToCents("25"), 2500);
    assert.equal(parsePriceToCents("25.5"), 2550);
    assert.equal(parsePriceToCents("0"), 0);
    assert.equal(parsePriceToCents("2.555"), null);
    assert.equal(parsePriceToCents("twenty"), null);
    assert.equal(parsePriceToCents(""), null);

    const { data: raw, error } = await service
      .from("services")
      .select("price_cents, length_minutes")
      .eq("id", chainFixA)
      .single();
    assert.equal(error, null, String(error));
    assert.equal(raw.price_cents, 2500);
    assert.equal(raw.length_minutes, 30);

    const page = await getServicesPage(clientA, tenantA, NOW);
    assert.equal(page.ok, true);
    if (!page.ok) return;
    const chain = page.data.rows.find((row) => row.id === chainFixA);
    assert.equal(chain.priceCents, 2500);
    assert.equal(priceWords(2500, "USD"), "$25.00");
    assert.equal(priceWords(0, "USD"), "Free");
  });

  test("an inactive service stays in the list and is marked", async () => {
    const page = await getServicesPage(clientA, tenantA, NOW);
    assert.equal(page.ok, true);
    if (!page.ok) return;
    const old = page.data.rows.find((row) => row.id === oldTuneA);
    assert.ok(old, "the inactive service is still listed");
    assert.equal(old.active, false);
    assert.equal(page.data.rows.filter((row) => row.active).length, 2);
  });

  test("the booking count and money for a service match the appointment rows", async () => {
    const page = await getServicesPage(clientA, tenantA, NOW);
    assert.equal(page.ok, true);
    if (!page.ok) return;
    const tune = page.data.rows.find((row) => row.id === tuneUpA);
    assert.equal(tune.bookings, 2, "a test booking and last year's booking do not count");
    assert.equal(tune.moneyCents, 13000);
    assert.equal(tune.bookingsWords, "2 bookings this year");
    assert.equal(tune.moneyWords, "$130.00");

    const never = page.data.rows.find((row) => row.id === oldTuneA);
    assert.equal(never.bookings, 0);
    assert.equal(never.bookingsWords, "Never booked.");
    assert.equal(never.moneyWords, "None yet");

    assert.equal(page.data.band, "3 services, 2 still offered, from $25 to $180.");
    assert.equal(servicesBand(page.data.rows), "3 services, 2 still offered, from $25 to $180.");
    assert.equal(mostBookedWords(page.data.mostBooked), `Your most booked service is Bike tune-up ${stamp}, 2 times this year.`);
    assert.equal(mostBookedWords(null), null);
    assert.equal(SERVICES_EMPTY.page, "No service is set up yet. Add the first one and your booking page can offer it.");
  });

  test("search and availability narrow the list while allTotal keeps the full count", async () => {
    const search = await getServicesPage(clientA, tenantA, NOW, { search: "tune" });
    assert.equal(search.ok, true, JSON.stringify(search));
    if (!search.ok) return;
    assert.equal(search.data.total, 2);
    assert.equal(search.data.allTotal, 3);
    assert.deepEqual(
      search.data.rows.map((row) => row.name).sort(),
      [`Bike tune-up ${stamp}`, `Old tune ${stamp}`],
    );

    const offered = await getServicesPage(clientA, tenantA, NOW, { availability: "offered" });
    assert.equal(offered.ok, true, JSON.stringify(offered));
    if (!offered.ok) return;
    assert.equal(offered.data.total, 2);
    assert.equal(offered.data.allTotal, 3);
    assert.ok(offered.data.rows.every((row) => row.active));

    const inactive = await getServicesPage(clientA, tenantA, NOW, {
      availability: "inactive",
    });
    assert.equal(inactive.ok, true, JSON.stringify(inactive));
    if (!inactive.ok) return;
    assert.equal(inactive.data.total, 1);
    assert.equal(inactive.data.rows[0].name, `Old tune ${stamp}`);
    assert.equal(inactive.data.allTotal, 3);

    const none = await getServicesPage(clientA, tenantA, NOW, { search: "no such service" });
    assert.equal(none.ok, true, JSON.stringify(none));
    if (!none.ok) return;
    assert.equal(none.data.total, 0);
    assert.equal(none.data.allTotal, 3);
    assert.deepEqual(none.data.rows, []);
  });

  test("the current month counts only completed real bookings", async () => {
    const made = await createService(clientA, tenantA, {
      name: `Month count ${stamp}`,
      priceCents: 3000,
      lengthMinutes: 45,
      description: null,
      offered: true,
    });
    assert.equal(made.ok, true, JSON.stringify(made));
    if (!made.ok) return;
    const id = made.data.id;

    await addBooking(tenantA, contactA, id, "2026-12-05T02:00:00Z");
    await addBooking(tenantA, contactA, id, "2026-12-06T02:00:00Z", { status: "cancelled" });
    await addBooking(tenantA, contactA, id, "2026-11-10T02:00:00Z");

    const page = await getServicesPage(clientA, tenantA, NOW);
    assert.equal(page.ok, true, JSON.stringify(page));
    if (!page.ok) return;
    const row = page.data.rows.find((service) => service.id === id);
    assert.ok(row);
    assert.equal(row.monthCompleted, 1);
    assert.equal(row.bookings, 3);
  });

  test("service detail shows its own year and hides foreign and disabled booking data", async () => {
    const detail = await getServicesPage(clientA, tenantA, NOW, { serviceId: tuneUpA });
    assert.equal(detail.ok, true, JSON.stringify(detail));
    assert.equal(detail.data.rows.length, 1);
    assert.equal(detail.data.rows[0].id, tuneUpA);
    assert.equal(detail.data.rows[0].bookings, 2);
    assert.equal(detail.data.detail.statuses.completed, 2);
    assert.equal(detail.data.detail.recent.length, 2);
    const hidden = await getServicesPage(clientA, tenantA, NOW, { serviceId: tuneUpA, bookingsEnabled: false });
    assert.equal(hidden.data.detail, null);
    assert.equal(hidden.data.rows[0].bookings, 0);
    const foreign = await getServicesPage(clientA, tenantA, NOW, { serviceId: tuneUpB });
    assert.deepEqual(foreign.data.rows, []);
    assert.equal(foreign.data.detail, null);
  });

  test("a duplicate name in the same business is refused", async () => {
    const again = await createService(clientA, tenantA, {
      name: `  bike TUNE-UP ${stamp}  `,
      priceCents: 1000,
      lengthMinutes: 30,
      description: null,
      offered: true,
    });
    assert.equal(again.ok, true, JSON.stringify(again));
    if (!again.ok) return;
    assert.deepEqual(again.data, { saved: false, reason: "duplicate" });
    assert.equal(SERVICE_NAME_TAKEN, "A service with this name is already in your business. Choose another name.");

    // Another business may use the same name.
    const other = await createService(clientB, tenantB, {
      name: `Bike tune-up ${stamp}`,
      priceCents: 1000,
      lengthMinutes: 30,
      description: null,
      offered: true,
    });
    assert.equal(other.ok, true, JSON.stringify(other));
    if (!other.ok) return;
    assert.equal(other.data.saved, true);
  });

  test("a service id from another business reads nothing", async () => {
    const read = await clientA.from("services").select("id").eq("id", tuneUpB);
    assert.equal(read.error, null, String(read.error));
    assert.deepEqual(read.data, []);

    const renamed = await updateService(clientA, tenantA, tuneUpB, {
      name: "Hijacked",
      priceCents: 1,
      lengthMinutes: 30,
      description: null,
      offered: true,
    });
    assert.equal(renamed.ok, true, JSON.stringify(renamed));
    if (!renamed.ok) return;
    assert.deepEqual(renamed.data, { saved: false, reason: "missing" });

    const { data: after } = await service
      .from("services")
      .select("name, price_cents")
      .eq("id", tuneUpB)
      .single();
    assert.equal(after.name, `Foreign service ${stamp}`);
    assert.equal(after.price_cents, 9900);
  });

  test("booking value keeps the saved price after the service price changes", async () => {
    const priceService = await createService(clientA, tenantA, {
      name: `Price stay ${stamp}`,
      priceCents: 5000,
      lengthMinutes: 60,
      description: null,
      offered: true,
    });
    assert.equal(priceService.ok, true, JSON.stringify(priceService));
    if (!priceService.ok) return;
    const id = priceService.data.id;

    await addBooking(tenantA, contactA, id, "2026-04-01T01:00:00Z");
    const raised = await updateService(clientA, tenantA, id, {
      name: `Price stay ${stamp}`,
      priceCents: 8000,
      lengthMinutes: 60,
      description: null,
      offered: true,
    });
    assert.equal(raised.ok, true, JSON.stringify(raised));
    await addBooking(tenantA, contactA, id, "2026-04-02T01:00:00Z");

    const page = await getServicesPage(clientA, tenantA, NOW);
    assert.equal(page.ok, true, JSON.stringify(page));
    if (!page.ok) return;
    const row = page.data.rows.find((service) => service.id === id);
    assert.ok(row);
    assert.equal(row.bookings, 2);
    assert.equal(row.moneyCents, 13000);
  });

  test("the admin role reads no service", async () => {
    const read = await adminClient.from("services").select("id, name");
    assert.equal(read.error, null, String(read.error));
    assert.equal((read.data ?? []).length, 0, `admin read ${read.data?.length ?? "no"} row(s)`);

    const { data: all } = await service.from("services").select("id").eq("tenant_id", tenantA);
    assert.equal((all ?? []).length > 0, true, "there are tenant rows to hide");

    const insert = await adminClient
      .from("services")
      .insert({ tenant_id: tenantA, name: "Admin made", price_cents: 100, length_minutes: 30 })
      .select("id");
    assert.equal((insert.data ?? []).length, 0, `admin inserted ${insert.data?.length ?? "no"} row(s)`);

    const owner = await clientA.from("services").select("id").eq("tenant_id", tenantA);
    assert.equal((owner.data ?? []).length > 0, true);
  });
}
