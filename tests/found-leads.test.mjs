import { afterAll, beforeAll, beforeEach, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Find clients: the free map search, the score reason, the Found source, the
 * platform-wide place claim, the 30 day release, the saved answer and the daily
 * cap. The map service is stubbed; no test calls Overpass.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP found leads gate: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const password = `Found-${stamp}`;
const tenantIds = [];
const userIds = [];
let tenantA;
let tenantB;
let tenantC;
let tenantD;
let tenantE;
let tenantF;
let clientA;
let clientB;
let session;
let calls = [];
let nextRows = [];
let placeFound = true;
let savedContactA;
let savedPlaceKey;
let phoneSequence = 0;

mock.module("@/lib/found-leads/overpass", () => ({
  fetchFoundPlaces: async (input) => {
    calls.push(input);
    return { placeFound, rows: nextRows };
  },
}));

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

const { searchFoundLeadsAction, saveFoundLeadAction } = await import(
  "@/app/(client)/leads/found-actions"
);
const {
  FOUND_EMPTY,
  buildOverpassBusinessQuery,
  foundRowLimitLine,
  scoreFoundPlace,
} = await import("@/lib/found-leads");
const { readPlanLimitState } = await import("@/lib/db/limits");

function actAs(tenantId) {
  session = {
    ok: true,
    data: {
      userId: crypto.randomUUID(),
      role: "client_admin",
      tenant: { id: tenantId, timezone: "UTC" },
      profile: { role: "client_admin", tenant_id: tenantId },
    },
  };
}

async function makeTenant(label, plan = "crm_system") {
  const row = await service
    .from("tenants")
    .insert({
      business_name: `Found QA ${label} ${stamp}`,
      slug: `found-qa-${label}-${stamp}-${crypto.randomUUID().slice(0, 6)}`,
      status: "active",
      plan,
      provider: "plivo",
      phone_number: `+1555${String(Math.floor(Math.random() * 9000000) + 1000000)}`,
      timezone: "UTC",
      currency_code: "USD",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(row.error, null, String(row.error));
  tenantIds.push(row.data.id);
  return row.data.id;
}

async function makeOwner(tenantId, label) {
  const email = `found-${label}-${stamp}@example.com`;
  const created = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  assert.equal(created.error, null, String(created.error));
  const userId = created.data.user.id;
  userIds.push(userId);

  const member = await service
    .from("tenant_members")
    .insert({ tenant_id: tenantId, user_id: userId, role: "client_admin" });
  assert.equal(member.error, null, String(member.error));

  const profile = await service
    .from("profiles")
    .update({ tenant_id: tenantId, active_tenant_id: tenantId })
    .eq("id", userId);
  assert.equal(profile.error, null, String(profile.error));

  const signed = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signIn = await signed.auth.signInWithPassword({ email, password });
  assert.equal(signIn.error, null, String(signIn.error));
  return signed;
}

function makeRow(placeKey, name, extra = {}) {
  phoneSequence += 1;
  const phone =
    extra.phone ??
    `+1555${String(stamp).slice(-6)}${String(phoneSequence).padStart(2, "0")}`;
  const row = scoreFoundPlace(
    placeKey,
    {
      name,
      phone,
      "addr:street": "Map Street",
      ...extra,
    },
    1.2,
  );
  assert.ok(row, "the test row has a phone");
  return row;
}

beforeAll(async () => {
  tenantA = await makeTenant("a");
  tenantB = await makeTenant("b");
  tenantC = await makeTenant("c");
  tenantD = await makeTenant("d");
  tenantE = await makeTenant("e", "starter");
  tenantF = await makeTenant("f", "full_automate");
  clientA = await makeOwner(tenantA, "a");
  clientB = await makeOwner(tenantB, "b");
  actAs(tenantA);
});

beforeEach(() => {
  calls = [];
  nextRows = [];
  placeFound = true;
});

afterAll(async () => {
  if (clientA) await clientA.auth.signOut();
  if (clientB) await clientB.auth.signOut();
  for (const tenantId of tenantIds) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
  }
  for (const userId of userIds) {
    await service.auth.admin.deleteUser(userId);
  }
  for (const tenantId of tenantIds) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("the row score matches its written reason", () => {
  const full = scoreFoundPlace(
    "node/1",
    {
      name: "Full Dental",
      phone: "+15550001",
      "addr:street": "Main Street",
      opening_hours: "Mo-Fr 09:00-17:00",
    },
    1.2,
  );
  assert.ok(full);
  assert.equal(full.score, 100);
  assert.equal(
    full.reason,
    "Has a phone. No website. Has a street address. Has opening hours. Score 100.",
  );

  const withWebsite = scoreFoundPlace(
    "node/2",
    { name: "Website Dental", phone: "+15550002", website: "https://example.com" },
    0.5,
  );
  assert.ok(withWebsite);
  assert.equal(withWebsite.score, 50);
  assert.equal(withWebsite.reason, "Has a phone. Has a website. Score 50.");

  assert.equal(scoreFoundPlace("node/3", { name: "No Phone" }, 0), null);
  assert.equal(FOUND_EMPTY, "Nothing new nearby. Try a wider range or another place.");
  assert.match(
    buildOverpassBusinessQuery("dental clinics", { lat: 10.3, lon: 123.9 }, 5),
    /around:5000,10\.3,123\.9/,
  );
});

test("a new business gets the Found source", async () => {
  const sources = await service
    .from("lead_sources")
    .select("key,label")
    .eq("tenant_id", tenantC)
    .eq("key", "found");
  assert.equal(sources.error, null, String(sources.error));
  assert.equal(sources.data.length, 1);
  assert.equal(sources.data[0].label, "Found");
});

test("a search saves a lead with source Found and claims the place", async () => {
  actAs(tenantA);
  savedPlaceKey = "node/1001";
  nextRows = [makeRow(savedPlaceKey, "Cebu Dental")];

  const result = await searchFoundLeadsAction({
    kind: "dental clinics",
    place: "Cebu City",
    rangeKm: 5,
  });
  assert.equal(result.status, "ok", JSON.stringify(result));
  if (result.status !== "ok") return;
  assert.equal(result.rows.length, 1);
  assert.equal(result.cached, false);
  assert.equal(calls.length, 1);

  const saved = await saveFoundLeadAction(result.rows[0]);
  assert.equal(saved.status, "created", JSON.stringify(saved));
  assert.ok(saved.contactId);
  savedContactA = saved.contactId;

  const contact = await service
    .from("contacts")
    .select("id,name,phone,source,notes")
    .eq("tenant_id", tenantA)
    .eq("phone", result.rows[0].phone)
    .single();
  assert.equal(contact.error, null, String(contact.error));
  assert.equal(contact.data.source, "found");
  assert.match(contact.data.notes, /Found on OpenStreetMap/);
  assert.match(contact.data.notes, /Score 92/);

  const claim = await service
    .from("lead_found_places")
    .select("tenant_id,contact_id")
    .eq("place_key", savedPlaceKey)
    .single();
  assert.equal(claim.error, null, String(claim.error));
  assert.equal(claim.data.tenant_id, tenantA);
  assert.equal(claim.data.contact_id, savedContactA);
});

test("a taken place is hidden from another business and the taker is not revealed", async () => {
  actAs(tenantB);
  nextRows = [makeRow(savedPlaceKey, "Cebu Dental B")];

  const result = await searchFoundLeadsAction({
    kind: "dental clinics",
    place: "Cebu City",
    rangeKm: 5,
  });
  assert.equal(result.status, "ok", JSON.stringify(result));
  if (result.status !== "ok") return;
  assert.equal(result.rows.some((row) => row.placeKey === savedPlaceKey), false);

  const direct = await clientB
    .from("lead_found_places")
    .select("tenant_id,contact_id")
    .eq("place_key", savedPlaceKey);
  assert.notEqual(direct.error, null, "a business cannot read the claim table");
  assert.equal(direct.data?.length ?? 0, 0);

  const keys = await clientB.rpc("lead_found_taken_keys", {
    p_tenant: tenantB,
    p_keys: [savedPlaceKey],
  });
  assert.equal(keys.error, null, String(keys.error));
  assert.deepEqual(keys.data, [savedPlaceKey]);
  assert.equal(JSON.stringify(keys.data).includes(tenantA), false, "the taker is not revealed");

  const refused = await saveFoundLeadAction(nextRows[0]);
  assert.equal(refused.status, "taken", JSON.stringify(refused));
  assert.match(refused.message, /Another business already took this place/);
});

test("the daily plan cap refuses with the plan sentence and calls nothing", async () => {
  actAs(tenantE);
  const day = new Date().toISOString().slice(0, 10);
  await db`
    insert into public.lead_found_search_usage (tenant_id, used_on, used)
    values (${tenantE}, ${day}, 3)
    on conflict (tenant_id, used_on) do update set used = 3
  `;
  nextRows = [makeRow("node/4001", "Cap Dental")];

  const result = await searchFoundLeadsAction({
    kind: "dental clinics",
    place: "Cebu City",
    rangeKm: 5,
  });
  assert.equal(result.status, "over_cap", JSON.stringify(result));
  if (result.status === "over_cap") {
    assert.equal(
      result.message,
      "You have used all 3 Find clients searches today on Starter; upgrade to Growth for 20 Find clients searches today.",
    );
  }
  assert.equal(calls.length, 0, "the map service is not called over the cap");

  const cache = await service
    .from("lead_found_search_cache")
    .select("cache_key")
    .eq("tenant_id", tenantE);
  assert.equal(cache.error, null, String(cache.error));
  assert.equal(cache.data.length, 0, "a refused search saves no answer");
});

test("a repeat search reads the saved answer and does not call the service again", async () => {
  actAs(tenantD);
  nextRows = [makeRow("node/5001", "Repeat Dental")];
  const input = { kind: "dental clinics", place: "Cebu City", rangeKm: 5 };

  const first = await searchFoundLeadsAction(input);
  assert.equal(first.status, "ok", JSON.stringify(first));
  if (first.status === "ok") assert.equal(first.cached, false);
  assert.equal(calls.length, 1);

  const second = await searchFoundLeadsAction(input);
  assert.equal(second.status, "ok", JSON.stringify(second));
  if (second.status === "ok") {
    assert.equal(second.cached, true);
    assert.equal(second.rows.length, 1);
  }
  assert.equal(calls.length, 1, "the second search reads the saved answer");

  const day = new Date().toISOString().slice(0, 10);
  const usage = await db`
    select used from public.lead_found_search_usage
    where tenant_id = ${tenantD} and used_on = ${day}
  `;
  assert.equal(usage[0]?.used, 1, "the repeat search does not take another search");
});

test("a dropped lead stays hidden for 30 days, then frees", async () => {
  assert.ok(savedContactA);
  const lost = await clientA.rpc("close_lead", {
    p_contact_id: savedContactA,
    p_state: "lost",
    p_reason: "No answer",
    p_later_until: null,
  });
  assert.equal(lost.error, null, String(lost.error));

  const released = await service
    .from("lead_found_places")
    .select("released_at")
    .eq("place_key", savedPlaceKey)
    .single();
  assert.equal(released.error, null, String(released.error));
  assert.ok(released.data.released_at, "dropping the lead releases the place");

  actAs(tenantB);
  const hidden = await searchFoundLeadsAction({
    kind: "dental clinics",
    place: "Cebu City",
    rangeKm: 5,
  });
  assert.equal(hidden.status, "ok", JSON.stringify(hidden));
  if (hidden.status === "ok") {
    assert.equal(hidden.rows.some((row) => row.placeKey === savedPlaceKey), false);
  }

  await db`
    update public.lead_found_places
    set released_at = now() - interval '31 days'
    where place_key = ${savedPlaceKey}
  `;

  const freed = await searchFoundLeadsAction({
    kind: "dental clinics",
    place: "Cebu City",
    rangeKm: 5,
  });
  assert.equal(freed.status, "ok", JSON.stringify(freed));
  if (freed.status !== "ok") return;
  const row = freed.rows.find((entry) => entry.placeKey === savedPlaceKey);
  assert.ok(row, "the place is visible after 30 days");

  const saved = await saveFoundLeadAction(row);
  assert.equal(saved.status, "created", JSON.stringify(saved));
  const claim = await service
    .from("lead_found_places")
    .select("tenant_id,contact_id")
    .eq("place_key", savedPlaceKey)
    .single();
  assert.equal(claim.error, null, String(claim.error));
  assert.equal(claim.data.tenant_id, tenantB, "the freed place can be taken by another business");
});

test("a Growth search keeps 50 rows and the cache keeps the same 50", async () => {
  actAs(tenantD);
  nextRows = Array.from({ length: 60 }, (_, index) =>
    makeRow(`node/${6000 + index}`, `Many Dental ${index}`),
  );

  const result = await searchFoundLeadsAction({
    kind: "restaurants",
    place: "Cebu City",
    rangeKm: 5,
  });
  assert.equal(result.status, "ok", JSON.stringify(result));
  if (result.status !== "ok") return;
  assert.equal(result.rows.length, 50);

  const cache = await service
    .from("lead_found_search_cache")
    .select("rows")
    .eq("tenant_id", tenantD)
    .eq("cache_key", "found:v1:restaurants|cebu city|5")
    .single();
  assert.equal(cache.error, null, String(cache.error));
  assert.equal(cache.data.rows.length, 50);
});

test("a Starter search keeps 10 rows and shows the row plan line", async () => {
  actAs(tenantE);
  const day = new Date().toISOString().slice(0, 10);
  await db`
    insert into public.lead_found_search_usage (tenant_id, used_on, used)
    values (${tenantE}, ${day}, 0)
    on conflict (tenant_id, used_on) do update set used = 0
  `;
  nextRows = Array.from({ length: 30 }, (_, index) =>
    makeRow(`node/${7000 + index}`, `Starter Dental ${index}`),
  );

  const result = await searchFoundLeadsAction({
    kind: "starter dental",
    place: "Cebu City",
    rangeKm: 5,
  });
  assert.equal(result.status, "ok", JSON.stringify(result));
  if (result.status !== "ok") return;
  assert.equal(result.rows.length, 10);
  if (result.status === "ok") assert.equal(result.remaining, 2);

  const cache = await service
    .from("lead_found_search_cache")
    .select("rows")
    .eq("tenant_id", tenantE)
    .eq("cache_key", "found:v1:starter dental|cebu city|5")
    .single();
  assert.equal(cache.error, null, String(cache.error));
  assert.equal(cache.data.rows.length, 10);

  const state = await readPlanLimitState(service, tenantE, { day });
  assert.equal(state.ok, true, state.ok ? "" : state.error.message);
  if (!state.ok) return;
  assert.equal(
    foundRowLimitLine(state.data)?.text,
    "Starter shows 10 rows per search. Growth shows 50.",
  );
});

test("an Agency search passes the old 20-search cap and uses the plan ceiling", async () => {
  actAs(tenantF);
  const day = new Date().toISOString().slice(0, 10);
  await db`
    insert into public.lead_found_search_usage (tenant_id, used_on, used)
    values (${tenantF}, ${day}, 20)
    on conflict (tenant_id, used_on) do update set used = 20
  `;
  nextRows = [makeRow("node/8001", "Agency Dental")];

  const result = await searchFoundLeadsAction({
    kind: "agency dental",
    place: "Cebu City",
    rangeKm: 5,
  });
  assert.equal(result.status, "ok", JSON.stringify(result));
  if (result.status !== "ok") return;
  assert.equal(result.remaining, 19);
  const usage = await db`
    select used from public.lead_found_search_usage
    where tenant_id = ${tenantF} and used_on = ${day}
  `;
  assert.equal(usage[0]?.used, 21, "the daily ledger grows past the old fixed 20 cap");
});

test("one business cannot read another business's saved answer", async () => {
  const read = await clientB
    .from("lead_found_search_cache")
    .select("cache_key")
    .eq("tenant_id", tenantA);
  assert.equal(read.error, null, String(read.error));
  assert.equal(read.data.length, 0);
});
