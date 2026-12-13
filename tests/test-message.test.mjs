import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * The test message: one good email sends and marks step 3 done, a bad address
 * is refused beside the field, a paused tenant cannot send, a capped tenant
 * gets the wait sentence, and a provider failure leaves the step undone.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP test message test: Supabase environment is not set.");
} else {
  process.env.PLATFORM_EMAIL_FROM = "pr-axis <onboarding@example.com>";
  const { sendTenantTestEmail, testEmailFieldError } = await import("@/lib/mail/test-message");
  const { createTestProvider } = await import("@/lib/mail/providers/test");
  const { getSetupChecklist } = await import("@/lib/db/setup");
  const { getLastTestMessage } = await import("@/lib/db/messages");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const tenants = [];
  const originalSettings = new Map();

  async function createTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Test Message QA ${label} ${stamp}`,
        slug: `test-message-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "Asia/Manila",
        contact_email: `owner-${label}-${stamp}@example.com`,
      })
      .select("*")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data;
  }

  async function setSetting(key, value) {
    const { error } = await service
      .from("system_settings")
      .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
    assert.equal(error, null, String(error));
  }

  async function testRow(tenantId) {
    const { data, error } = await service
      .from("messages")
      .select("id, is_test, status, channel, subject")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    assert.equal(error, null, String(error));
    return data;
  }

  const SETTING_KEYS = [
    "mail_minute_limit",
    "mail_tenant_day_limit",
    "mail_plan_day_crm_system",
    "mail_plan_day_full_automate",
    "mail_global_day_limit",
    "mail_cost_micros",
    "mail_warn_percent",
    "mail_global_paused",
  ];

  beforeAll(async () => {
    for (const key of SETTING_KEYS) {
      const { data } = await service
        .from("system_settings")
        .select("value")
        .eq("key", key)
        .maybeSingle();
      originalSettings.set(key, data?.value ?? null);
    }
    for (const [key, value] of Object.entries({
      mail_minute_limit: "10",
      mail_tenant_day_limit: "100",
      mail_plan_day_crm_system: "50",
      mail_plan_day_full_automate: "500",
      mail_global_day_limit: "30",
      mail_cost_micros: "250",
      mail_warn_percent: "80",
      mail_global_paused: "false",
    })) {
      await setSetting(key, value);
    }
  });

  afterAll(async () => {
    for (const id of tenants) {
      await service.from("messages").delete().eq("tenant_id", id);
      await service.from("mail_outbox").delete().eq("tenant_id", id);
      await service.from("mail_send_ledger").delete().eq("tenant_id", id);
      await service.from("tenants").delete().eq("id", id);
    }
    for (const [key, value] of originalSettings) {
      if (value === null) await service.from("system_settings").delete().eq("key", key);
      else await setSetting(key, value);
    }
  });

  test("a good email sends, is marked as a test, and marks the step done", async () => {
    const tenant = await createTenant("good");
    const provider = createTestProvider({ ok: true, providerMessageId: "test-1" });

    const result = await sendTenantTestEmail(service, {
      tenantId: tenant.id,
      businessName: tenant.business_name,
      from: "onboarding@example.com",
      to: `hand-${stamp}@example.com`,
      provider,
    });
    assert.deepEqual(result, { ok: true });
    assert.equal(provider.calls.length, 1);
    assert.match(provider.calls[0].raw, /Your messaging is working/);

    const row = await testRow(tenant.id);
    assert.equal(row.is_test, true);
    assert.equal(row.status, "sent");
    assert.equal(row.channel, "email");

    const outbox = await service
      .from("mail_outbox")
      .select("reason, state")
      .eq("tenant_id", tenant.id)
      .eq("reason", "test");
    assert.equal(outbox.data?.length, 1);
    assert.equal(outbox.data?.[0].state, "sent");

    const checklist = await getSetupChecklist(service, tenant);
    assert.equal(checklist.ok, true);
    assert.equal(checklist.ok && checklist.data.steps[2].done, true);
  });

  test("a bad address is refused beside the field", () => {
    assert.equal(
      testEmailFieldError("not-an-email"),
      "Add a full email address, like name@example.com.",
    );
    assert.equal(testEmailFieldError(""), "Add an email address for the test.");
    assert.equal(testEmailFieldError("aj@example.com"), null);
  });

  test("a paused tenant cannot send", async () => {
    const tenant = await createTenant("paused");
    await service.from("tenants").update({ workflows_paused: true }).eq("id", tenant.id);
    const provider = createTestProvider();

    const result = await sendTenantTestEmail(service, {
      tenantId: tenant.id,
      businessName: tenant.business_name,
      from: "onboarding@example.com",
      to: `paused-${stamp}@example.com`,
      provider,
    });
    assert.equal(result.ok, false);
    assert.equal(result.ok ? "" : result.reason, "paused");
    assert.match(result.ok ? "" : result.message, /Sending is paused/);
    assert.equal(provider.calls.length, 0);

    const checklist = await getSetupChecklist(service, tenant);
    assert.equal(checklist.ok && checklist.data.steps[2].done, false);
  });

  test("a capped tenant gets the wait sentence", async () => {
    const tenant = await createTenant("cap");
    await setSetting("mail_minute_limit", "1");
    const provider = createTestProvider({ ok: true, providerMessageId: "cap-1" });

    const first = await sendTenantTestEmail(service, {
      tenantId: tenant.id,
      businessName: tenant.business_name,
      from: "onboarding@example.com",
      to: `cap-1-${stamp}@example.com`,
      provider,
    });
    assert.deepEqual(first, { ok: true });

    const second = await sendTenantTestEmail(service, {
      tenantId: tenant.id,
      businessName: tenant.business_name,
      from: "onboarding@example.com",
      to: `cap-2-${stamp}@example.com`,
      provider,
    });
    assert.equal(second.ok, false);
    assert.equal(second.ok ? "" : second.reason, "cap");
    assert.equal(second.ok ? "" : second.message, "Wait a moment, then try again.");
    assert.equal(provider.calls.length, 1);
    await setSetting("mail_minute_limit", "10");
  });

  test("the last test reads empty, then reads the failed row", async () => {
    const tenant = await createTenant("last");
    const empty = await getLastTestMessage(service, tenant.id);
    assert.equal(empty.ok, true, String(empty.error));
    assert.equal(empty.ok && empty.data, null);

    const provider = createTestProvider({ ok: false, reason: "rejected", status: 422 });
    await sendTenantTestEmail(service, {
      tenantId: tenant.id,
      businessName: tenant.business_name,
      from: "onboarding@example.com",
      to: `last-${stamp}@example.com`,
      provider,
    });

    const last = await getLastTestMessage(service, tenant.id);
    assert.equal(last.ok, true, String(last.error));
    assert.equal(last.ok && last.data?.status, "failed");
    assert.match(last.ok ? (last.data?.provider_error ?? "") : "", /did not send/);
  });

  test("a failed provider send leaves the step undone", async () => {
    const tenant = await createTenant("fail");
    const provider = createTestProvider({ ok: false, reason: "rejected", status: 422 });

    const result = await sendTenantTestEmail(service, {
      tenantId: tenant.id,
      businessName: tenant.business_name,
      from: "onboarding@example.com",
      to: `fail-${stamp}@example.com`,
      provider,
    });
    assert.equal(result.ok, false);
    assert.equal(result.ok ? "" : result.reason, "failed");
    assert.equal(
      result.ok ? "" : result.message,
      "The message did not send, so please try again in a minute.",
    );

    const row = await testRow(tenant.id);
    assert.equal(row.is_test, true);
    assert.equal(row.status, "failed");

    const checklist = await getSetupChecklist(service, tenant);
    assert.equal(checklist.ok && checklist.data.steps[2].done, false);
  });
}
