import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { sessionClient } from "./support/admin-session.mjs";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The preview admin actions run through the real admin guard and a real
 * Supabase admin session. Only the request cookie plumbing is replaced, so the
 * session lookup, role check, service-role writes, audit rows and expiry are
 * exercised.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP client preview admin test: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const db = connectDatabase(databaseUrl);

// The admin actions read the request client through the session guard, and the
// module is imported below, so the stand-in must be in place before that import.
let serverClient = null;
mock.module("@/lib/supabase/server", () => ({
  getServerSupabase: async () => serverClient,
}));

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });

const stamp = Date.now();
const slug = `client-preview-admin-${stamp}`;
const adminEmail = `${slug}@example.com`;
const adminPassword = `Pw-${stamp}`;
const DAY_MS = 86_400_000;

let tenantId;
let adminId;
let adminClient;

beforeAll(async () => {
  const migration = readFileSync(
    "supabase/migrations/20261130000200_client_preview.sql",
    "utf8",
  );
  await db.unsafe(migration);
  await db.unsafe(migration);

  const tenant = await service
    .from("tenants")
    .insert({ slug, business_name: "Preview admin test" })
    .select("id")
    .single();
  assert.equal(tenant.error, null, String(tenant.error));
  tenantId = tenant.data.id;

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
});

afterAll(async () => {
  if (tenantId) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await db`delete from public.tenants where id = ${tenantId}`;
  }
  if (adminId) await service.auth.admin.deleteUser(adminId);
  await db.close();
});

const { regenerateClientPreviewToken, setClientPreviewEnabled } = await import(
  "@/app/(admin)/admin/clients/actions"
);

async function previewRow() {
  const [row] = await db`
    select preview_enabled, preview_token, preview_expires_at
    from public.tenants where id = ${tenantId}
  `;
  return row;
}

async function auditRows(action) {
  return db`
    select action, actor_id, actor_role, target_type, target_id, detail
    from public.audit_log
    where tenant_id = ${tenantId} and action = ${action}
    order by created_at asc
  `;
}

test("enabling the preview stores a fresh 30-day expiry and writes its audit row", async () => {
  const before = await previewRow();
  const startedAt = Date.now();

  const enabled = await setClientPreviewEnabled(tenantId, true);
  assert.equal(enabled.error, null, String(enabled.error));

  const after = await previewRow();
  assert.equal(after.preview_enabled, true);
  assert.equal(after.preview_token, before.preview_token, "turning on must keep the token");

  const expiry = new Date(after.preview_expires_at).getTime();
  assert.ok(Number.isFinite(expiry), String(after.preview_expires_at));
  assert.ok(expiry >= startedAt + 30 * DAY_MS - 5_000, `expiry too early: ${expiry}`);
  assert.ok(expiry <= Date.now() + 30 * DAY_MS + 5_000, `expiry too late: ${expiry}`);

  const audits = await auditRows("preview.enabled");
  assert.equal(audits.length, 1);
  assert.equal(audits[0].actor_id, adminId);
  assert.equal(audits[0].actor_role, "praxis_admin");
  assert.equal(audits[0].target_type, "tenant");
  assert.equal(audits[0].target_id, tenantId);
  assert.equal(
    audits[0].detail.expiresAt,
    new Date(after.preview_expires_at).toISOString(),
  );
});

test("turning the preview off clears the expiry, keeps the token and writes its audit row", async () => {
  const before = await previewRow();

  const disabled = await setClientPreviewEnabled(tenantId, false);
  assert.equal(disabled.error, null, String(disabled.error));

  const after = await previewRow();
  assert.equal(after.preview_enabled, false);
  assert.equal(after.preview_expires_at, null);
  assert.equal(after.preview_token, before.preview_token);

  const audits = await auditRows("preview.disabled");
  assert.equal(audits.length, 1);
  assert.equal(audits[0].actor_id, adminId);
  assert.equal(audits[0].actor_role, "praxis_admin");
  assert.equal(audits[0].target_type, "tenant");
  assert.equal(audits[0].target_id, tenantId);
  assert.equal(audits[0].detail.expiresAt, null);
});

test("turning it back on revives the same token with a new expiry", async () => {
  const before = await previewRow();
  const startedAt = Date.now();

  const enabled = await setClientPreviewEnabled(tenantId, true);
  assert.equal(enabled.error, null, String(enabled.error));

  const after = await previewRow();
  assert.equal(after.preview_enabled, true);
  assert.equal(after.preview_token, before.preview_token);
  const expiry = new Date(after.preview_expires_at).getTime();
  assert.ok(expiry >= startedAt + 30 * DAY_MS - 5_000);
  assert.ok(expiry <= Date.now() + 30 * DAY_MS + 5_000);

  assert.equal((await auditRows("preview.enabled")).length, 2);
});

test("regenerating replaces the token, leaves the toggle and expiry, and writes its audit row", async () => {
  const before = await previewRow();

  const regenerated = await regenerateClientPreviewToken(tenantId);
  assert.equal(regenerated.error, null, String(regenerated.error));

  const after = await previewRow();
  assert.notEqual(after.preview_token, before.preview_token);
  assert.match(after.preview_token, /^[0-9a-f]{48}$/);
  assert.equal(after.preview_enabled, true);
  assert.equal(
    new Date(after.preview_expires_at).getTime(),
    new Date(before.preview_expires_at).getTime(),
  );

  const audits = await auditRows("preview.token_regenerated");
  assert.equal(audits.length, 1);
  assert.equal(audits[0].actor_id, adminId);
  assert.equal(audits[0].actor_role, "praxis_admin");
  assert.equal(audits[0].target_type, "tenant");
  assert.equal(audits[0].target_id, tenantId);
  assert.deepEqual(audits[0].detail, {});
});
