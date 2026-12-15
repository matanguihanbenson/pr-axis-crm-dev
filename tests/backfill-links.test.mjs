import { afterAll, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { bookingPageLink } from "@/lib/onboarding";
import { backfillBookingLinks } from "@/lib/db/booking-link-backfill";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP booking link backfill gates: Supabase environment is not set.");
  process.exit(0);
}

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const origin = "https://crm.example.test";
const created = [];

afterAll(async () => {
  for (const id of created) {
    await db`delete from tenants where id = ${id}::uuid`;
  }
  await db.close();
});

async function createTenant(label, bookingLink) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Backfill QA ${label}`,
      slug: `backfill-qa-${stamp}-${label}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${label === "a" ? "1" : "2"}`,
      timezone: "UTC",
      a2p_status: "not_required",
      booking_link: bookingLink,
    })
    .select("id, slug, booking_link")
    .single();
  assert.equal(error, null, String(error));
  created.push(data.id);
  return data;
}

test("the service role can read the append-only audit log", async () => {
  const { error } = await service.from("audit_log").select("id").limit(1);
  assert.equal(error, null, String(error));
});

test("the backfill fills only empty links and a second run fills nothing", async () => {
  const empty = await createTenant("a", null);
  const custom = await createTenant("b", "https://custom.example.test/book");

  const first = await backfillBookingLinks(service, origin);
  assert.ok(first.updated >= 1, "at least the tenant with no link was filled");

  const { data: afterFirst } = await service
    .from("tenants")
    .select("id, booking_link")
    .in("id", [empty.id, custom.id]);
  const filled = afterFirst.find((tenant) => tenant.id === empty.id);
  const untouched = afterFirst.find((tenant) => tenant.id === custom.id);
  assert.equal(filled.booking_link, bookingPageLink(empty.slug, origin));
  assert.equal(untouched.booking_link, "https://custom.example.test/book");

  const { data: beforeSecond } = await service.from("tenants").select("id, booking_link");
  const linksBefore = new Map((beforeSecond ?? []).map((tenant) => [tenant.id, tenant.booking_link]));

  await backfillBookingLinks(service, origin);

  const { data: afterSecond } = await service.from("tenants").select("id, booking_link");
  // Another test can add a business with no link while this test runs, so the
  // count is not zero here. No link that was already stored may change.
  for (const tenant of afterSecond ?? []) {
    const before = linksBefore.get(tenant.id);
    if (before === undefined || before === null || String(before).trim() === "") continue;
    assert.equal(tenant.booking_link, before, "a stored link is never replaced on a second run");
  }
  assert.equal(
    afterSecond.find((tenant) => tenant.id === empty.id).booking_link,
    filled.booking_link,
    "the filled link survives the second run",
  );
  assert.equal(
    afterSecond.find((tenant) => tenant.id === custom.id).booking_link,
    "https://custom.example.test/book",
  );
});
