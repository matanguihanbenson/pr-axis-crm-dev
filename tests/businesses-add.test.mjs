import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Self-serve Add a business: one business with its own settings, the limit
 * refuses and writes nothing, an owner cannot read across, a Member is refused,
 * and the switcher hides the press from staff.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP businesses add test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

let currentSession = null;
let currentServerClient = null;
mock.module("@/lib/auth/session", () => ({
  getClientSession: async () => currentSession,
}));
mock.module("@/lib/supabase/server", () => ({
  getServerSupabase: async () => currentServerClient,
}));

const { addBusinessAction, addBusinessSlotAction } = await import("@/lib/auth/business-actions");
const { businessLimitSentence, ADD_BUSINESS_COPY } = await import("@/lib/business-words");
const { planModuleIds } = await import("@/lib/modules");
const { readPlatformSettings, tenantFeatureDefaults } = await import("@/lib/db/platform-modules");

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = connectDatabase(databaseUrl);
const stamp = Date.now();

const tenants = [];
const users = [];
const slotIds = [];
let originalSettings = new Map();

// The add action names its addresses, so a run that stops early leaves fixed
// slugs behind. Clearing them first keeps the next run from a false refusal.
const FIXED_SLUGS = [
  "northline-plumbing",
  "northline-east",
  "northline-west",
  "second-studio",
  "third-studio",
  "member-business",
  "direct-member-business",
];

async function clearFixedSlugs() {
  const { error } = await service.from("tenants").delete().in("slug", FIXED_SLUGS);
  assert.equal(error, null, String(error));
}

let tenantEntry;
let tenantFull;
let ownerEntry;
let ownerFull;
let memberEntry;

async function makeTenant(label, overrides = {}) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Business QA ${label} ${stamp}`,
      slug: `business-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      timezone: "America/New_York",
      currency_code: "USD",
      contact_name: `Owner ${label}`,
      contact_email: `owner-${label}-${stamp}@example.com`,
      contact_phone: "+15550101010",
      notify_email: `alerts-${label}-${stamp}@example.com`,
      notify_phone: "+15550101011",
      ...overrides,
    })
    .select("*")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data;
}

async function makeUser(tenantRow, label, role) {
  const email = `business-${label}-${stamp}@example.com`;
  const password = `Business-${stamp}`;
  const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(created.error, null, String(created.error));
  const user = created.data.user;
  users.push(user.id);
  const member = await service.from("tenant_members").insert({
    user_id: user.id,
    tenant_id: tenantRow.id,
    role,
  });
  assert.equal(member.error, null, String(member.error));
  const profile = await service
    .from("profiles")
    .update({
      email,
      full_name: `Person ${label}`,
      tenant_id: tenantRow.id,
      active_tenant_id: tenantRow.id,
      role,
    })
    .eq("id", user.id);
  assert.equal(profile.error, null, String(profile.error));

  const auth = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signed = await auth.auth.signInWithPassword({ email, password });
  assert.equal(signed.error, null, String(signed.error));
  return { id: user.id, email, client: auth };
}

function sessionFor(user, tenantRow, role = "client_admin") {
  return {
    ok: true,
    data: {
      userId: user.id,
      email: user.email,
      profile: { id: user.id, email: user.email, role },
      tenant: tenantRow,
      role,
      businesses: [
        { tenantId: tenantRow.id, businessName: tenantRow.business_name, role, isActive: true },
      ],
    },
  };
}

async function counts(tenantIds) {
  const out = {};
  for (const table of ["tenants", "tenant_members", "contacts", "pipeline_stages"]) {
    let request = service.from(table).select("*", { count: "exact", head: true });
    if (tenantIds) {
      request = request.in(table === "tenants" ? "id" : "tenant_id", tenantIds);
    }
    const { count, error } = await request;
    assert.equal(error, null, `${table}: ${error}`);
    out[table] = count ?? 0;
  }
  return out;
}

async function slotCount(userId) {
  const { count, error } = await service
    .from("business_slots")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  assert.equal(error, null, String(error));
  return count ?? 0;
}

async function ownedTenants(userId) {
  const { data, error } = await service
    .from("tenant_members")
    .select("tenant_id")
    .eq("user_id", userId)
    .eq("role", "client_admin");
  assert.equal(error, null, String(error));
  return data.map((row) => row.tenant_id);
}

beforeAll(async () => {
  await clearFixedSlugs();
  const migration = readFileSync("supabase/migrations/20261215009500_business_add.sql", "utf8");
  await db.unsafe(migration);

  const saved = await service
    .from("system_settings")
    .select("key, value")
    .in("key", [
      "business_limit_crm_system",
      "business_limit_full_automate",
      "business_slot_price",
      "business_slot_monthly",
    ]);
  assert.equal(saved.error, null, String(saved.error));
  for (const row of saved.data ?? []) originalSettings.set(row.key, row.value);

  // This suite checks the old one-and-three limits; Growth now seeds 3 and Agency 10.
  const legacyLimits = await service.from("system_settings").upsert(
    [
      { key: "business_limit_crm_system", value: "1" },
      { key: "business_limit_full_automate", value: "3" },
    ],
    { onConflict: "key" },
  );
  assert.equal(legacyLimits.error, null, String(legacyLimits.error));

  tenantEntry = await makeTenant("entry", {
    plan: "crm_system",
    timezone: "Europe/London",
    currency_code: "GBP",
    provider: "plivo",
  });
  tenantFull = await makeTenant("full", {
    plan: "full_automate",
    timezone: "America/Chicago",
    currency_code: "CAD",
    provider: "twilio",
  });
  ownerEntry = await makeUser(tenantEntry, "entry-owner", "client_admin");
  ownerFull = await makeUser(tenantFull, "full-owner", "client_admin");
  memberEntry = await makeUser(tenantEntry, "entry-member", "client_user");
});

afterAll(async () => {
  if (originalSettings.size > 0) {
    for (const [key, value] of originalSettings) {
      await service.from("system_settings").upsert({ key, value }, { onConflict: "key" });
    }
  }
  for (const tenantId of tenants) {
    await service.from("contacts").delete().eq("tenant_id", tenantId);
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
  }
  for (const userId of users) {
    await service.from("business_slots").delete().eq("user_id", userId);
  }
  await service.from("health_events").delete().is("tenant_id", null).eq("code", "CRM_UNAUTHORIZED");
  for (const tenantId of tenants) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await clearFixedSlugs();
  for (const userId of users) {
    await service.auth.admin.deleteUser(userId).catch(() => undefined);
  }
  await db.close();
});

test("adding a business writes one business with its own default settings and opens it", async () => {
  const beforeOwned = await ownedTenants(ownerFull.id);

  currentSession = sessionFor(ownerFull, tenantFull);
  currentServerClient = ownerFull.client;
  const result = await addBusinessAction({
    businessName: "Northline Plumbing",
    addressName: "Northline Plumbing",
  });

  assert.equal(result.error, null, JSON.stringify(result));
  assert.ok(result.business, "the action reports the new business");
  assert.equal(result.business.businessName, "Northline Plumbing");
  assert.equal(result.business.slug, "northline-plumbing");
  assert.equal(result.business.usedSlot, false);
  tenants.push(result.business.tenantId);

  const afterOwned = await ownedTenants(ownerFull.id);
  assert.equal(afterOwned.length, beforeOwned.length + 1, "writes exactly one business");

  const { data: created, error } = await service
    .from("tenants")
    .select("*")
    .eq("id", result.business.tenantId)
    .single();
  assert.equal(error, null, String(error));
  assert.equal(created.business_name, "Northline Plumbing");
  assert.equal(created.slug, "northline-plumbing");
  assert.equal(created.status, "active");
  assert.equal(created.plan, tenantFull.plan);
  assert.equal(created.timezone, tenantFull.timezone, "time zone comes from the owner's business");
  assert.equal(created.currency_code, tenantFull.currency_code, "country/currency comes from the owner");
  assert.equal(created.provider, tenantFull.provider);
  assert.equal(created.contact_name, tenantFull.contact_name);
  assert.equal(created.contact_email, tenantFull.contact_email);
  assert.equal(created.contact_phone, tenantFull.contact_phone);
  assert.equal(created.notify_email, tenantFull.notify_email);
  assert.equal(created.work_word, "visit", "field word default");
  assert.equal(created.brand_color, "#60a5fa", "default brand color");
  assert.equal(created.theme, "charcoal", "default theme");
  assert.equal(created.booking_link, `http://localhost:3000/booking/northline-plumbing`);
  assert.ok(
    Array.isArray(created.booking_meeting_methods) &&
      created.booking_meeting_methods.some((method) => method.id === "phone"),
    "default meeting method",
  );

  const { data: membership } = await service
    .from("tenant_members")
    .select("user_id, role")
    .eq("tenant_id", created.id);
  assert.deepEqual(membership, [{ user_id: ownerFull.id, role: "client_admin" }]);

  const { data: profile } = await service
    .from("profiles")
    .select("active_tenant_id")
    .eq("id", ownerFull.id)
    .single();
  assert.equal(profile.active_tenant_id, created.id, "the new business opens at once");

  const { data: stages } = await service
    .from("pipeline_stages")
    .select("name, position, pipeline_id")
    .eq("tenant_id", created.id)
    .order("position");
  assert.deepEqual(
    stages.map((stage) => stage.name),
    ["New", "Contacted", "Booked", "Won", "Lost"],
  );
  const { data: pipelines } = await service
    .from("pipelines")
    .select("id, name, is_default")
    .eq("tenant_id", created.id);
  assert.equal(pipelines.length, 1);
  assert.equal(pipelines[0].name, "Contacts");
  assert.equal(pipelines[0].is_default, true);
  assert.ok(stages.every((stage) => stage.pipeline_id === pipelines[0].id));

  const { data: parentSources } = await service
    .from("lead_sources")
    .select("key")
    .eq("tenant_id", tenantFull.id)
    .order("key");
  const { data: sources } = await service
    .from("lead_sources")
    .select("key")
    .eq("tenant_id", created.id)
    .order("key");
  assert.deepEqual(
    sources.map((row) => row.key),
    parentSources.map((row) => row.key),
    "default lead sources copied",
  );
  assert.ok(sources.length > 0);

  const { data: modules } = await service
    .from("tenant_modules")
    .select("module_id, enabled")
    .eq("tenant_id", created.id);
  const moduleMap = new Map(modules.map((row) => [row.module_id, row.enabled]));
  for (const moduleId of planModuleIds()) {
    assert.equal(moduleMap.get(moduleId), true, `${moduleId} is enabled for the plan`);
  }

  const platform = await readPlatformSettings(service);
  assert.equal(platform.ok, true, JSON.stringify(platform));
  const expectedFeatures = tenantFeatureDefaults(platform.data);
  const { data: features } = await service
    .from("tenant_module_features")
    .select("module_id, feature_id, enabled")
    .eq("tenant_id", created.id);
  assert.equal(features.length, expectedFeatures.length, "default feature rows copied");
  const featureMap = new Map(
    features.map((row) => [`${row.module_id}:${row.feature_id}`, row.enabled]),
  );
  for (const feature of expectedFeatures) {
    assert.equal(
      featureMap.get(`${feature.module_id}:${feature.feature_id}`),
      feature.enabled,
      `${feature.module_id}:${feature.feature_id} matches a normal new business`,
    );
  }

  const { count: contacts } = await service
    .from("contacts")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", created.id);
  assert.equal(contacts, 0, "the new business starts empty");

  const { data: audit } = await service
    .from("audit_log")
    .select("action, target_id, detail")
    .eq("tenant_id", created.id)
    .eq("action", "tenant.created");
  assert.equal(audit.length, 1);
  assert.equal(audit[0].detail.source, "self_serve");
  assert.equal(audit[0].detail.parent_tenant_id, tenantFull.id);

  // The inherited time zone and country/currency can be changed afterwards.
  const timezoneChanged = await ownerFull.client.rpc("update_tenant_settings", {
    p_tenant_id: created.id,
    p_business_name: created.business_name,
    p_contact_name: created.contact_name ?? "",
    p_contact_email: created.contact_email ?? "",
    p_contact_phone: created.contact_phone ?? "",
    p_notify_email: created.notify_email ?? "",
    p_notify_phone: created.notify_phone ?? "",
    p_booking_link: created.booking_link ?? "",
    p_review_link: created.review_link ?? "",
    p_brand_color: created.brand_color ?? "#60a5fa",
    p_timezone: "America/Denver",
  });
  assert.equal(timezoneChanged.error, null, String(timezoneChanged.error));
  const currencyChanged = await ownerFull.client.rpc("set_tenant_currency", { p_code: "EUR" });
  assert.equal(currencyChanged.error, null, String(currencyChanged.error));
  const { data: changed } = await service
    .from("tenants")
    .select("timezone, currency_code")
    .eq("id", created.id)
    .single();
  assert.equal(changed.timezone, "America/Denver");
  assert.equal(changed.currency_code, "EUR");

  const { count: matchingSlug } = await service
    .from("tenants")
    .select("id", { count: "exact", head: true })
    .eq("slug", "northline-plumbing");
  assert.equal(matchingSlug, 1, "one business exists for the address name");
});

test("the limit refuses with the plan number and prices and writes nothing", async () => {
  const before = await counts([tenantEntry.id]);
  const beforeOwned = await ownedTenants(ownerEntry.id);

  currentSession = sessionFor(ownerEntry, tenantEntry);
  currentServerClient = ownerEntry.client;
  const refused = await addBusinessAction({
    businessName: "Second Studio",
    addressName: "second-studio",
  });

  assert.equal(refused.needsSlot, true);
  assert.equal(refused.field, "slot");
  assert.equal(refused.limit, 1);
  assert.equal(refused.slotPriceCents, 2500);
  assert.equal(refused.slotMonthlyCents, 1500);
  const expected =
    "You have used all 1 business on Growth; upgrade to Agency for 3 businesses, or add a slot for $25 once and $15 a month while a business uses it.";
  assert.equal(refused.error, expected);
  assert.equal(refused.fields.slot, expected);
  assert.equal(
    businessLimitSentence(1, 2500, 1500, {
      label: "Growth",
      nextLabel: "Agency",
      nextLimit: 3,
    }),
    expected,
    "the sentence comes from the settings numbers",
  );

  const after = await counts([tenantEntry.id]);
  assert.equal(after.tenants, before.tenants, "a refused add writes no tenant row for the owner");
  assert.equal(after.tenant_members, before.tenant_members, "no membership was written");
  assert.equal(await slotCount(ownerEntry.id), 0, "no slot was written");
  const { data: absent } = await service
    .from("tenants")
    .select("id")
    .eq("slug", "second-studio")
    .maybeSingle();
  assert.equal(absent, null);
  assert.deepEqual(await ownedTenants(ownerEntry.id), beforeOwned);
  const { data: profile } = await service
    .from("profiles")
    .select("active_tenant_id")
    .eq("id", ownerEntry.id)
    .single();
  assert.equal(profile.active_tenant_id, tenantEntry.id, "the active business did not move");

  // Changed price keys change the refusal and the slot record, with no code change.
  await service
    .from("system_settings")
    .upsert(
      [
        { key: "business_slot_price", value: "3000" },
        { key: "business_slot_monthly", value: "1800" },
      ],
      { onConflict: "key" },
    );
  const repriced = await addBusinessAction({
    businessName: "Second Studio",
    addressName: "second-studio",
  });
  assert.equal(
    repriced.error,
    "You have used all 1 business on Growth; upgrade to Agency for 3 businesses, or add a slot for $30 once and $18 a month while a business uses it.",
  );

  const requestKey = crypto.randomUUID();
  const slotResult = await addBusinessSlotAction(requestKey);
  assert.equal(slotResult.error, null, JSON.stringify(slotResult));
  assert.equal(slotResult.slot?.priceCents, 3000);
  assert.equal(slotResult.slot?.monthlyCents, 1800);
  slotIds.push(slotResult.slot.id);

  const repeated = await addBusinessSlotAction(requestKey);
  assert.equal(repeated.error, null, JSON.stringify(repeated));
  assert.equal(repeated.slot.id, slotResult.slot.id, "a repeated press keeps one slot");
  const { data: slotRows } = await service
    .from("business_slots")
    .select("*")
    .eq("user_id", ownerEntry.id)
    .eq("request_key", requestKey);
  assert.equal(slotRows.length, 1, "one slot row is recorded");
  assert.equal(slotRows[0].used_by_tenant_id, null, "an empty slot is free");
  assert.equal(slotRows[0].price_cents, 3000);
  assert.equal(slotRows[0].monthly_cents, 1800);

  const added = await addBusinessAction({
    businessName: "Second Studio",
    addressName: "second-studio",
  });
  assert.equal(added.error, null, JSON.stringify(added));
  assert.equal(added.business?.usedSlot, true);
  tenants.push(added.business.tenantId);
  assert.equal((await ownedTenants(ownerEntry.id)).length, beforeOwned.length + 1);

  const { data: usedSlot } = await service
    .from("business_slots")
    .select("used_by_tenant_id")
    .eq("id", slotResult.slot.id)
    .single();
  assert.equal(usedSlot.used_by_tenant_id, added.business.tenantId, "the slot now holds the business");

  // The entry plan is now full again: one included business plus the one used slot.
  const third = await addBusinessAction({
    businessName: "Third Studio",
    addressName: "third-studio",
  });
  assert.equal(third.needsSlot, true);
  assert.equal(third.limit, 1);
  assert.equal(third.fields.slot, repriced.error);
  assert.equal((await ownedTenants(ownerEntry.id)).length, beforeOwned.length + 1);

  // The next plan includes three: its fourth business is the one refused.
  currentSession = sessionFor(ownerFull, tenantFull);
  currentServerClient = ownerFull.client;
  const fullSecond = await addBusinessAction({
    businessName: "Northline East",
    addressName: "northline-east",
  });
  assert.equal(fullSecond.error, null, JSON.stringify(fullSecond));
  tenants.push(fullSecond.business.tenantId);
  assert.equal((await ownedTenants(ownerFull.id)).length, 3);
  const fullThird = await addBusinessAction({
    businessName: "Northline West",
    addressName: "northline-west",
  });
  assert.equal(fullThird.needsSlot, true);
  assert.equal(fullThird.limit, 3);
  assert.match(
    fullThird.fields.slot,
    /^You have used all 3 businesses on Agency; contact pr-axis to raise it, or add a slot for \$30 once and \$18 a month while a business uses it\.$/,
  );
  assert.equal((await ownedTenants(ownerFull.id)).length, 3);
});

test("plain refusals sit beside the field and write nothing", async () => {
  const before = await counts(null);
  currentSession = sessionFor(ownerFull, tenantFull);
  currentServerClient = ownerFull.client;

  const blankName = await addBusinessAction({
    businessName: "   ",
    addressName: "blank-name",
  });
  assert.equal(blankName.fields.businessName, "Enter a business name.");
  assert.equal(blankName.error, "Enter a business name.");
  assert.equal(blankName.field, "businessName");

  const blankAddress = await addBusinessAction({
    businessName: "Another Name",
    addressName: "   ",
  });
  assert.equal(blankAddress.fields.addressName, "Enter an address name.");
  assert.equal(blankAddress.error, "Enter an address name.");

  const sameName = await addBusinessAction({
    businessName: "  northline plumbing ",
    addressName: "different-address",
  });
  assert.equal(
    sameName.fields.businessName,
    "You already have a business with this name.",
  );
  assert.equal(sameName.error, "You already have a business with this name.");
  assert.equal(sameName.field, "businessName");

  const sameAddress = await addBusinessAction({
    businessName: "Different Name",
    addressName: "Northline Plumbing",
  });
  assert.equal(
    sameAddress.fields.addressName,
    "That address name is already used. Choose another one.",
  );
  assert.equal(sameAddress.error, "That address name is already used. Choose another one.");
  assert.equal(sameAddress.field, "addressName");

  const after = await counts(null);
  assert.equal(after.tenants, before.tenants, "no refused add wrote a business");
  assert.equal(after.tenant_members, before.tenant_members);
});

test("a Member cannot reach the add screen or the actions", async () => {
  const beforeSlots = await slotCount(memberEntry.id);
  currentSession = sessionFor(memberEntry, tenantEntry, "client_user");
  currentServerClient = memberEntry.client;

  const refusedAdd = await addBusinessAction({
    businessName: "Member Business",
    addressName: "member-business",
  });
  assert.ok(refusedAdd.error, "a Member is refused the add action");
  assert.equal(refusedAdd.business, undefined);

  const refusedSlot = await addBusinessSlotAction(crypto.randomUUID());
  assert.ok(refusedSlot.error, "a Member is refused the slot action");
  assert.equal(refusedSlot.slot, undefined);

  for (const slug of ["member-business", "direct-member-business"]) {
    const { data: absent } = await service
      .from("tenants")
      .select("id")
      .eq("slug", slug)
      .maybeSingle();
    assert.equal(absent, null, `a Member add wrote no ${slug} business`);
  }
  const { count: memberMemberships } = await service
    .from("tenant_members")
    .select("user_id", { count: "exact", head: true })
    .eq("user_id", memberEntry.id);
  assert.equal(memberMemberships, 1, "a Member add wrote no membership");
  assert.equal(await slotCount(memberEntry.id), beforeSlots, "a Member slot press writes nothing");

  // The database refuses the same call even if the screen guard is bypassed.
  const direct = await memberEntry.client.rpc("create_business", {
    p_business_name: "Direct Member Business",
    p_address_name: "direct-member-business",
    p_modules: [],
    p_features: [],
  });
  assert.ok(direct.error, "the RPC refuses a Member");
  assert.match(direct.error.message, /CRM_UNAUTHORIZED/);
  const directSlot = await memberEntry.client.rpc("add_business_slot", {
    p_request_key: crypto.randomUUID(),
  });
  assert.ok(directSlot.error, "the slot RPC refuses a Member");
  assert.equal(await slotCount(memberEntry.id), beforeSlots);

  const switcher = readFileSync("components/client/BusinessSwitcher.tsx", "utf8");
  const dialog = readFileSync("components/client/AddBusinessDialog.tsx", "utf8");
  const layout = readFileSync("app/(client)/layout.tsx", "utf8");
  assert.match(switcher, /canAddBusiness \?/);
  assert.match(switcher, /ADD_BUSINESS_COPY\.item/);
  assert.match(dialog, /ADD_BUSINESS_COPY\.title/);
  assert.match(dialog, /ADD_BUSINESS_COPY\.businessName/);
  assert.match(dialog, /ADD_BUSINESS_COPY\.addressName/);
  assert.equal((dialog.match(/<Input\b/g) ?? []).length, 2, "the dialog asks only two fields");
  assert.match(layout, /canAddBusiness=\{role === "client_admin"\}/);
});

test("a Member and an owner cannot read across to another business", async () => {
  const ownedByEntry = await ownedTenants(ownerEntry.id);
  const ownedByFull = await ownedTenants(ownerFull.id);
  assert.ok(ownedByEntry.length >= 2, "the owner has a second business");
  assert.ok(ownedByFull.length >= 3, "the other owner has businesses");
  const secondBusiness = ownedByEntry.find((id) => id !== tenantEntry.id);
  const { data: fullProfile } = await service
    .from("profiles")
    .select("active_tenant_id")
    .eq("id", ownerFull.id)
    .single();
  const fullBusiness = ownedByFull.find((id) => id === fullProfile.active_tenant_id);
  assert.ok(secondBusiness);
  assert.ok(fullBusiness);

  async function makeContact(tenantId, name) {
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name,
        email: `${name.toLowerCase().replace(/\s+/g, "-")}-${stamp}@example.com`,
        source: "manual",
        lifecycle: "lead",
      })
      .select("id, tenant_id")
      .single();
    assert.equal(error, null, String(error));
    return data;
  }

  const contactEntry = await makeContact(tenantEntry.id, "Entry Person");
  const contactSecond = await makeContact(secondBusiness, "Second Person");
  const contactFull = await makeContact(fullBusiness, "Full Person");

  // Fixture works: the Member reads their own business's contact.
  const own = await memberEntry.client
    .from("contacts")
    .select("id")
    .eq("id", contactEntry.id)
    .maybeSingle();
  assert.equal(own.error, null, String(own.error));
  assert.equal(own.data?.id, contactEntry.id);

  // The Member of the first business cannot read the owner's second business.
  const memberSecondContacts = await memberEntry.client
    .from("contacts")
    .select("id")
    .eq("id", contactSecond.id);
  assert.equal(memberSecondContacts.error, null, String(memberSecondContacts.error));
  assert.equal(memberSecondContacts.data?.length ?? 0, 0, "the Member reads no second-business contact");

  const memberSecondByTenant = await memberEntry.client
    .from("contacts")
    .select("id")
    .eq("tenant_id", secondBusiness);
  assert.equal(memberSecondByTenant.data?.length ?? 0, 0);

  const memberSecondTenant = await memberEntry.client
    .from("tenants")
    .select("id")
    .eq("id", secondBusiness);
  assert.equal(memberSecondTenant.data?.length ?? 0, 0, "the Member reads no second-business row");

  const memberSecondSources = await memberEntry.client
    .from("lead_sources")
    .select("id")
    .eq("tenant_id", secondBusiness);
  assert.equal(memberSecondSources.data?.length ?? 0, 0);

  // One owner cannot read inside the other owner's business.
  currentSession = sessionFor(ownerEntry, { ...tenantEntry, id: secondBusiness });
  currentServerClient = ownerEntry.client;
  const ownerReadsOther = await ownerEntry.client
    .from("contacts")
    .select("id")
    .eq("id", contactFull.id);
  assert.equal(ownerReadsOther.error, null, String(ownerReadsOther.error));
  assert.equal(ownerReadsOther.data?.length ?? 0, 0, "an owner reads no other owner's contact");
  const ownerReadsOtherTenant = await ownerEntry.client
    .from("tenants")
    .select("id")
    .eq("id", fullBusiness);
  assert.equal(ownerReadsOtherTenant.data?.length ?? 0, 0);
  const ownerReadsOtherStages = await ownerEntry.client
    .from("pipeline_stages")
    .select("id")
    .eq("tenant_id", fullBusiness);
  assert.equal(ownerReadsOtherStages.data?.length ?? 0, 0);

  const otherReadsOwner = await ownerFull.client
    .from("contacts")
    .select("id")
    .eq("id", contactSecond.id);
  assert.equal(otherReadsOwner.error, null, String(otherReadsOwner.error));
  assert.equal(otherReadsOwner.data?.length ?? 0, 0, "the other owner reads no contact either");
  const otherReadsOwnerTenant = await ownerFull.client
    .from("tenants")
    .select("id")
    .eq("id", secondBusiness);
  assert.equal(otherReadsOwnerTenant.data?.length ?? 0, 0);
  const otherReadsOwnerSources = await ownerFull.client
    .from("lead_sources")
    .select("id")
    .eq("tenant_id", secondBusiness);
  assert.equal(otherReadsOwnerSources.data?.length ?? 0, 0);

  // Each owner still reads their own active business's contact.
  const ownOwner = await ownerEntry.client
    .from("contacts")
    .select("id")
    .eq("id", contactSecond.id)
    .maybeSingle();
  assert.equal(ownOwner.error, null, String(ownOwner.error));
  assert.equal(ownOwner.data?.id, contactSecond.id);
  const ownOtherOwner = await ownerFull.client
    .from("contacts")
    .select("id")
    .eq("id", contactFull.id)
    .maybeSingle();
  assert.equal(ownOtherOwner.error, null, String(ownOtherOwner.error));
  assert.equal(ownOtherOwner.data?.id, contactFull.id);

  assert.equal(ADD_BUSINESS_COPY.item, "Add a business");
});
