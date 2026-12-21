import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const migration = read("supabase/migrations/20261222030000_app_context.sql");

test("the context function is granted to the signed-in role only", () => {
  assert.match(migration, /revoke all on function public\.app_context\(\) from public, anon/);
  assert.match(migration, /grant execute on function public\.app_context\(\) to authenticated/);
  assert.ok(!/grant execute[\s\S]{0,80}to anon/.test(migration), "anon cannot call it");
});

test("it derives the user from the session and never takes a business id", () => {
  assert.match(migration, /create or replace function public\.app_context\(\)\s*returns jsonb/);
  assert.match(migration, /auth\.uid\(\)/);
  assert.ok(!/p_tenant_id/.test(migration), "no tenant id comes from the app");
});

test("it is owner-safe and pinned", () => {
  assert.match(migration, /security definer/);
  assert.match(migration, /set search_path = public, pg_temp/);
  assert.match(migration, /from public\.list_my_tenants\(\)/);
});

test("a dead or missing session returns only the closed answer", () => {
  const dead = migration.slice(migration.indexOf("if v_uid is null"), migration.indexOf("select * into v_profile"));
  assert.match(dead, /jsonb_build_object\('session_active', false\)/);
  assert.ok(!/tenant/.test(dead), "a dead session gets no business");
});

test("a member with no business gets no business, role or flags", () => {
  const branch = migration.slice(
    migration.indexOf("if v_tenant_id is null"),
    migration.indexOf("select * into v_tenant"),
  );
  assert.match(branch, /'tenant', null/);
  assert.match(branch, /'role', null/);
  assert.ok(!/'modules'/.test(branch), "no flags without a business");
});

test("no token leaves the function", () => {
  assert.equal(
    (migration.match(/'review_token'/g) ?? []).length,
    1,
    "review_token only appears where it is removed",
  );
  assert.ok(migration.includes("- 'review_token' - 'preview_token' - 'booking_token'"));
  assert.ok(!/secret|api_key|password/i.test(migration), "no secret-shaped field is named");
});

test("the app makes one context call per request", () => {
  const appContext = read("lib/db/app-context.ts");
  assert.match(appContext, /export const getAppContext = cache\(loadAppContext\)/);
  assert.equal(
    (appContext.match(/\.rpc\("app_context"\)/g) ?? []).length,
    1,
    "one call site",
  );
  assert.ok(appContext.includes("[app_context_unavailable]"), "a missing function is logged");
  assert.ok(appContext.includes("return null"), "a missing function falls back");

  for (const file of ["lib/auth/session.ts", "app/(client)/layout.tsx"]) {
    assert.ok(!read(file).includes('rpc("app_context")'), `${file} shares the cached answer`);
  }
});

test("the Turnstile pair is read once, not twice", () => {
  const turnstile = read("lib/auth/turnstile.ts");
  assert.equal((turnstile.match(/resolveSettings\(/g) ?? []).length, 1);
  assert.ok(!turnstile.includes("resolveSetting("), "the single-key read is gone");
});
