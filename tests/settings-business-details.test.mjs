import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { databaseUrlFromEnv } from "./support/database.mjs";

const form = readFileSync("components/client/TenantSettingsForm.tsx", "utf8");
const actions = readFileSync("app/(client)/settings/actions.ts", "utf8");
const validation = readFileSync("lib/utils/validation.ts", "utf8");
const guides = readFileSync("lib/guides-content.ts", "utf8");

test("Business details has business name, currency, time zone, location and logo fields", () => {
  assert.match(form, /label="Business name"[\s\S]*?name="businessName"/);
  assert.match(form, /label="Currency"[\s\S]*?name="currencyCode"[\s\S]*?options=\{currencyChoices\}/);
  assert.match(form, /hint="Used for invoices and money totals\."/);
  assert.match(form, /label="Time zone"[\s\S]*?name="timezone"[\s\S]*?options=\{timezoneChoices\}/);
  assert.match(form, /label="Location"[\s\S]*?name="businessAddress"/);
  assert.match(form, /label="Logo"[\s\S]*?name="logoUrl"[\s\S]*?type="url"/);
  assert.match(form, /hint="Shown on your booking page and in messages\."/);
});

test("Business details saves optimistically, keeps the loading and outcome toasts, and rolls back", () => {
  assert.match(form, /useOptimisticSave<\s*BusinessDetailsValues,\s*FormData\s*>/);
  assert.match(form, /value=\{optimistic\.businessName\}/);
  assert.match(form, /value=\{optimistic\.currencyCode\}/);
  assert.match(form, /value=\{optimistic\.timezone\}/);
  assert.match(form, /value=\{optimistic\.businessAddress\}/);
  assert.match(form, /value=\{optimistic\.logoUrl\}/);
  assert.match(form, /loading: "Saving the settings…"/);
  assert.match(form, /toast\.show\(TOAST_COPY\.settingsSaved\(\)\)/);
  assert.match(form, /toast\.show\(toastFailed\("save your settings", error\)\)/);
  assert.match(form, /onError: \(error\) => \{/);
  assert.match(form, /router\.refresh\(\)/);
});

test("settings action saves time zone, location and logo and keeps existing settings", () => {
  assert.match(actions, /p_business_address: parsed\.data\.businessAddress \?\? ""/);
  assert.match(actions, /p_timezone: parsed\.data\.timezone \?\? ""/);
  assert.match(actions, /set_tenant_currency/);
  assert.match(actions, /p_code: nextCurrency/);
  assert.match(actions, /p_business_phone: session\.data\.tenant\.business_phone \?\? ""/);
  assert.match(actions, /p_message_name: session\.data\.tenant\.message_name \?\? ""/);
  assert.match(actions, /hasLogo \? \{ logoUrl: String\(formData\.get\("logoUrl"\) \?\? ""\) \}/);
  assert.match(actions, /\.from\("tenants"\)\s*\.update\(\{ logo_url: parsed\.data\.logoUrl \|\| null/);
  assert.match(actions, /\.eq\("id", session\.data\.tenant\.id\)/);
  assert.match(validation, /logoUrl: z\s*\.union\(\[z\.string\(\)\.trim\(\)\.url\("[^"]+"\), z\.literal\(""\)\]\)\s*\.optional\(\)/);
});

test("client help covers the switcher slots and Business details labels", () => {
  const start = guides.indexOf('slug: "settings"');
  assert.ok(start > 0);
  const article = guides.slice(start, guides.indexOf('slug: "billing"', start));
  assert.match(article, /\*\*Available Slot\*\*/);
  assert.doesNotMatch(article, /\[\+\] Available Slot/);
  assert.match(article, /\*\*Time zone\*\*/);
  assert.match(article, /\*\*Location\*\*/);
  assert.match(article, /\*\*Logo\*\*/);
  assert.match(article, /Switching to \[business name\]\.\.\./);
  assert.match(article, /Time zone/);
  assert.match(article, /Location/);
  assert.match(article, /Logo/);
  assert.doesNotMatch(readFileSync("lib/guides-content.ts", "utf8"), /admin-guides-content/);
});

// Focused database proof that Settings -> Business -> Business details persists
// name, time zone, location and logo, and refuses a broken logo URL.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP Business details database proof: Supabase environment is not set.");
} else {
  mock.module("server-only", () => ({}));
  mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

  const service = createClient(url, serviceKey, { auth: { persistSession: false } });
  const stamp = Date.now();
  let currentSession = null;

  const sessionModule = await import("@/lib/auth/session");
  mock.module("@/lib/auth/session", () => ({
    ...sessionModule,
    getClientSession: async () => currentSession,
  }));
  const supabaseModule = await import("@/lib/supabase/server");
  mock.module("@/lib/supabase/server", () => ({
    ...supabaseModule,
    getServerSupabase: async () => currentClient,
  }));

  const { updateSettingsAction } = await import("@/app/(client)/settings/actions");
  let currentClient = service;

  test("Business details action saves name, time zone, location and logo for this business only", async () => {
    const tenantRow = await service
      .from("tenants")
      .insert({
        business_name: `Details QA ${stamp}`,
        slug: `details-qa-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        phone_number: `+1555${String(stamp).slice(-5)}1`,
        timezone: "UTC",
        currency_code: "USD",
        booking_slot_minutes: 30,
        a2p_status: "not_required",
        business_hours: {},
      })
      .select("id")
      .single();
    assert.equal(tenantRow.error, null, String(tenantRow.error));
    const tenantId = tenantRow.data.id;

    const email = `details-qa-${stamp}@example.com`;
    const password = `DetailsQA-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({ tenant_id: tenantId, active_tenant_id: tenantId, role: "client_admin", full_name: "Details QA" })
      .eq("id", created.data.user.id);
    assert.equal(profile.error, null, String(profile.error));

    const client = createClient(url, anonKey, { auth: { persistSession: false } });
    const signed = await client.auth.signInWithPassword({ email, password });
    assert.equal(signed.error, null, String(signed.error));

    const tenant = await service.from("tenants").select("*").eq("id", tenantId).single();
    assert.equal(tenant.error, null, String(tenant.error));
    currentSession = {
      ok: true,
      data: { tenant: tenant.data, role: "client_admin", userId: created.data.user.id, email },
    };
    currentClient = client;

    const data = new FormData();
    data.set("businessName", `Details QA renamed ${stamp}`);
    data.set("currencyCode", "EUR");
    data.set("timezone", "Asia/Manila");
    data.set("businessAddress", "12 Mabini Street, Manila");
    data.set("logoUrl", "https://example.com/business-logo.png");
    data.set("contactName", "Ana");
    data.set("contactEmail", "ana@example.com");
    data.set("contactPhone", "+15550001111");
    data.set("notifyEmail", "notify@example.com");
    data.set("notifyPhone", "+15550002222");
    data.set("bookingLink", "https://example.com/book");
    data.set("reviewLink", "https://example.com/review");
    data.set("brandColor", "#4f46e5");
    data.set("workWord", "project");

    const saved = await updateSettingsAction({ error: null, notice: null, fields: {} }, data);
    assert.equal(saved.error, null, String(saved.error));
    assert.equal(saved.notice, "Your settings are saved.");

    const after = await service.from("tenants").select("*").eq("id", tenantId).single();
    assert.equal(after.error, null, String(after.error));
    assert.equal(after.data.business_name, `Details QA renamed ${stamp}`);
    assert.equal(after.data.currency_code, "EUR");
    assert.equal(after.data.timezone, "Asia/Manila");
    assert.equal(after.data.business_address, "12 Mabini Street, Manila");
    assert.equal(after.data.logo_url, "https://example.com/business-logo.png");
    assert.equal(after.data.contact_email, "ana@example.com");

    const bad = new FormData();
    for (const [key, value] of data.entries()) bad.set(key, value);
    bad.set("logoUrl", "not-a-url");
    const refused = await updateSettingsAction({ error: null, notice: null, fields: {} }, bad);
    assert.ok(refused.error);
    assert.ok(refused.fields.logoUrl);
    const still = await service.from("tenants").select("logo_url").eq("id", tenantId).single();
    assert.equal(still.data.logo_url, "https://example.com/business-logo.png");

    await service.auth.admin.deleteUser(created.data.user.id);
    await service.from("tenant_members").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  });
}
