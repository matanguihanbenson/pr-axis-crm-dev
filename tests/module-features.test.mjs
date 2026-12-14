import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { buildNav, featureKey, getModule } from "@/lib/modules";
import { sessionClient } from "./support/admin-session.mjs";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Per-module feature controls. The actions run through the real admin guard
 * and a real Supabase admin session. Only the request cookie plumbing and
 * Next's revalidation calls are replaced.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const databaseUrl = databaseUrlFromEnv();
if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP module feature test: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const db = connectDatabase(databaseUrl);

// The admin actions reach the request client through the session guard, and
// they are imported below, so the stand-in must be registered first.
let serverClient = null;
mock.module("@/lib/supabase/server", () => ({
  getServerSupabase: async () => serverClient,
}));

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });

const stamp = Date.now();
const adminEmail = `module-features-${stamp}@example.com`;
const adminPassword = `Pw-${stamp}`;
let adminId;
let tenantId;
let secondTenantId;
let adminClient;

const { toggleTenantModuleFeature, restoreTenantModuleFeatureDefaults, togglePlatformModule, togglePlatformFeature, setPlatformModuleNewTenantDefault, setPlatformFeatureNewTenantDefault } =
  await import("@/app/(admin)/admin/clients/actions");
const { getPublicBookingTenant } = await import("@/lib/db/booking");
const { readFeatureEnabled } = await import("@/lib/db/module-features");
const { readNewTenantModuleIds, readPlatformSettings, seedTenantFeatureDefaults } = await import(
  "@/lib/db/platform-modules"
);

async function createTenant(label) {
  const slug = `module-features-${label}-${stamp}`;
  const created = await service
    .from("tenants")
    .insert({ slug, business_name: `Module features ${label}`, status: "active" })
    .select("id, slug")
    .single();
  assert.equal(created.error, null, String(created.error));
  return created.data;
}

async function auditRows(action) {
  return db`
    select action, actor_id, detail
    from public.audit_log
    where action = ${action}
    order by created_at asc
  `;
}

beforeAll(async () => {
  const migration = readFileSync("supabase/migrations/20261130000300_module_features.sql", "utf8");
  await db.unsafe(migration);
  await db.unsafe(migration);

  const admin = await service.auth.admin.createUser({
    email: adminEmail,
    password: adminPassword,
    email_confirm: true,
  });
  assert.equal(admin.error, null, String(admin.error));
  adminId = admin.data.user.id;
  const promoted = await service
    .from("profiles")
    .update({ role: "praxis_admin" })
    .eq("id", adminId);
  assert.equal(promoted.error, null, String(promoted.error));

  const auth = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signIn = await auth.auth.signInWithPassword({
    email: adminEmail,
    password: adminPassword,
  });
  assert.equal(signIn.error, null, String(signIn.error));
  adminClient = await sessionClient({
    url,
    anonKey,
    accessToken: signIn.data.session.access_token,
    refreshToken: signIn.data.session.refresh_token,
  });
  serverClient = adminClient;

  tenantId = (await createTenant("a")).id;
  secondTenantId = (await createTenant("b")).id;
  assert.equal((await seedTenantFeatureDefaults(service, tenantId, adminId)).ok, true);
  assert.equal((await seedTenantFeatureDefaults(service, secondTenantId, adminId)).ok, true);
});

afterAll(async () => {
  for (const id of [tenantId, secondTenantId]) {
    if (!id) continue;
    await db`delete from public.audit_log where tenant_id = ${id}`;
    await db`delete from public.tenant_module_features where tenant_id = ${id}`;
    await db`delete from public.tenants where id = ${id}`;
  }
  await db`delete from public.platform_modules where module_id in ('booking_page', 'appointment')`;
  await db`delete from public.platform_module_features where module_id in ('booking_page', 'appointment')`;
  if (adminId) {
    // The platform switches write audit rows with no tenant, so the per-tenant
    // delete above never reaches them. This actor exists only for this run.
    await db`delete from public.audit_log where tenant_id is null and actor_id = ${adminId}`;
    await service.auth.admin.deleteUser(adminId);
  }
  await db.close();
});

test("the registry declares the approved features and route ownership", () => {
  assert.deepEqual(
    getModule("booking_page").features.map((feature) => feature.id),
    ["booking_form"],
  );
  assert.equal(
    getModule("core_crm").routes.find((route) => route.href === "/contacts")?.featureId,
    "contacts",
  );
  assert.equal(getModule("appointment").routes[0].featureId, "calendar");
  assert.deepEqual(getModule("extra_workflow_pack").features, []);
  assert.deepEqual(getModule("extra_channel").features, []);
  assert.deepEqual(getModule("extra_pipeline").features, []);
});

test("buildNav drops a route when its feature is off and keeps it when on", () => {
  const on = buildNav(["core_crm"], ["core_crm:dashboard", "core_crm:contacts", "core_crm:pipeline"]);
  assert.ok(on.some((route) => route.href === "/contacts"));
  const off = buildNav(["core_crm"], ["core_crm:dashboard", "core_crm:pipeline"]);
  assert.ok(!off.some((route) => route.href === "/contacts"));
  assert.ok(off.some((route) => route.href === "/pipeline"));
});

test("a feature toggle persists, writes one audit row and turns the booking page off", async () => {
  const [tenant] = await db`select slug from public.tenants where id = ${tenantId}`;
  assert.ok((await getPublicBookingTenant(tenant.slug)).data);

  const off = await toggleTenantModuleFeature(
    tenantId,
    "booking_page",
    "booking_form",
    false,
  );
  assert.equal(off.error, null, String(off.error));
  assert.equal(off.enabled, false);

  const [row] = await db`
    select enabled from public.tenant_module_features
    where tenant_id = ${tenantId} and module_id = 'booking_page' and feature_id = 'booking_form'
  `;
  assert.equal(row.enabled, false);
  assert.equal((await getPublicBookingTenant(tenant.slug)).data, null);

  const audits = await auditRows("module.feature.disabled");
  assert.ok(audits.some((entry) => entry.detail.featureId === "booking_form"));

  const on = await toggleTenantModuleFeature(tenantId, "booking_page", "booking_form", true);
  assert.equal(on.error, null, String(on.error));
  assert.ok((await getPublicBookingTenant(tenant.slug)).data);
});

test("restore defaults removes the overrides and writes module.features.restored", async () => {
  await toggleTenantModuleFeature(tenantId, "core_crm", "contacts", false);
  const restored = await restoreTenantModuleFeatureDefaults(tenantId, "core_crm");
  assert.equal(restored.error, null, String(restored.error));

  const [row] = await db`
    select count(*)::int as count from public.tenant_module_features
    where tenant_id = ${tenantId} and module_id = 'core_crm'
  `;
  assert.equal(row.count, 0);
  assert.ok((await auditRows("module.features.restored")).some((entry) => entry.detail.moduleId === "core_crm"));
});

test("platform off beats tenant on without rewriting tenant rows", async () => {
  const [tenant] = await db`select slug from public.tenants where id = ${tenantId}`;
  const [before] = await db`
    select enabled from public.tenant_module_features
    where tenant_id = ${tenantId} and module_id = 'booking_page' and feature_id = 'booking_form'
  `;
  assert.equal(before.enabled, true);

  const off = await togglePlatformFeature("booking_page", "booking_form", false);
  assert.equal(off.error, null, String(off.error));
  assert.equal(await readFeatureEnabled(service, tenantId, "booking_page", "booking_form"), false);
  assert.equal(await readFeatureEnabled(service, secondTenantId, "booking_page", "booking_form"), false);
  assert.equal((await getPublicBookingTenant(tenant.slug)).data, null);

  const [after] = await db`
    select enabled from public.tenant_module_features
    where tenant_id = ${tenantId} and module_id = 'booking_page' and feature_id = 'booking_form'
  `;
  assert.equal(after.enabled, true, "the tenant row must stay recorded");
  assert.ok((await auditRows("platform.feature.disabled")).length >= 1);

  const on = await togglePlatformFeature("booking_page", "booking_form", true);
  assert.equal(on.error, null, String(on.error));
  assert.ok((await getPublicBookingTenant(tenant.slug)).data);
});

test("a platform module off hides every feature and rejects a tenant enable", async () => {
  const off = await togglePlatformModule("appointment", false);
  assert.equal(off.error, null, String(off.error));
  assert.equal(await readFeatureEnabled(service, tenantId, "appointment", "calendar"), false);

  const rejected = await toggleTenantModuleFeature(
    tenantId,
    "appointment",
    "calendar",
    true,
  );
  assert.match(String(rejected.error), /Switched off for all clients/);

  const on = await togglePlatformModule("appointment", true);
  assert.equal(on.error, null, String(on.error));
  assert.equal(await readFeatureEnabled(service, tenantId, "appointment", "calendar"), true);
});

test("platform defaults control new tenants only", async () => {
  assert.equal((await setPlatformModuleNewTenantDefault("booking_page", false)).error, null);
  const defaultsOff = await readNewTenantModuleIds();
  assert.ok(!defaultsOff.includes("booking_page"));

  const first = await createTenant("default-off");
  assert.equal((await seedTenantFeatureDefaults(service, first.id, adminId)).ok, true);
  const [firstModule] = await db`
    select enabled from public.tenant_modules
    where tenant_id = ${first.id} and module_id = 'booking_page'
  `;
  assert.equal(firstModule.enabled, false, "the new tenant follows the platform module default");
  const [firstRow] = await db`
    select enabled from public.tenant_module_features
    where tenant_id = ${first.id} and module_id = 'booking_page' and feature_id = 'booking_form'
  `;
  assert.equal(firstRow.enabled, true, "feature defaults still follow the feature registry default");

  assert.equal((await setPlatformModuleNewTenantDefault("booking_page", true)).error, null);
  const defaultsOn = await readNewTenantModuleIds();
  assert.ok(defaultsOn.includes("booking_page"));
  const [firstAgain] = await db`
    select enabled from public.tenant_modules
    where tenant_id = ${first.id} and module_id = 'booking_page'
  `;
  assert.equal(firstAgain.enabled, false, "a later default change never rewrites an existing tenant");

  assert.equal(
    (await setPlatformFeatureNewTenantDefault("booking_page", "booking_form", false)).error,
    null,
  );
  const featureOff = await createTenant("feature-default-off");
  assert.equal((await seedTenantFeatureDefaults(service, featureOff.id, adminId)).ok, true);
  const [featureOffRow] = await db`
    select enabled from public.tenant_module_features
    where tenant_id = ${featureOff.id} and module_id = 'booking_page' and feature_id = 'booking_form'
  `;
  assert.equal(featureOffRow.enabled, false);

  assert.equal(
    (await setPlatformFeatureNewTenantDefault("booking_page", "booking_form", true)).error,
    null,
  );
  const featureOn = await createTenant("feature-default-on");
  assert.equal((await seedTenantFeatureDefaults(service, featureOn.id, adminId)).ok, true);
  const [featureOnRow] = await db`
    select enabled from public.tenant_module_features
    where tenant_id = ${featureOn.id} and module_id = 'booking_page' and feature_id = 'booking_form'
  `;
  assert.equal(featureOnRow.enabled, true);
  const [featureOffAgain] = await db`
    select enabled from public.tenant_module_features
    where tenant_id = ${featureOff.id} and module_id = 'booking_page' and feature_id = 'booking_form'
  `;
  assert.equal(featureOffAgain.enabled, false, "a later feature default change never rewrites an existing tenant");

  await db`delete from public.tenants where id in (${first.id}, ${featureOff.id}, ${featureOn.id})`;
});

test("platform tables are not readable by anon clients", async () => {
  const result = await anon.from("platform_modules").select("module_id").limit(1);
  assert.ok(result.error, "anon must not read platform settings");
});
