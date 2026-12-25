import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

mock.module("server-only", () => ({}));
const navigation = await import("next/navigation");
mock.module("next/navigation", () => ({ ...navigation, useRouter: () => ({ refresh() {} }) }));
mock.module("@/app/(client)/dashboard/actions", () => ({
  hideFirstRunChecklistAction: async () => ({ ok: true }),
}));

const {
  FIRST_RUN_CHECKLIST_COPY,
  FIRST_RUN_STEP_COPY,
  buildFirstRunChecklist,
} = await import("@/lib/first-run-checklist");
const { FirstRunChecklist } = await import("@/components/client/FirstRunChecklist");
const { getFirstRunChecklist } = await import("@/lib/db/first-run-checklist");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

const FRESH_RAW = {
  client_count: 0,
  invoice_count: 0,
  has_payment_key: false,
  business_name: "Ana Studio",
  currency_code: null,
  hidden: false,
};

test("the checklist has four plain steps and the right page for each press", () => {
  assert.equal(FIRST_RUN_CHECKLIST_COPY.title, "Set up your business");
  assert.equal(FIRST_RUN_CHECKLIST_COPY.hide, "Hide this");
  assert.equal(FIRST_RUN_CHECKLIST_COPY.done, "Done");
  assert.deepEqual(
    FIRST_RUN_STEP_COPY.map((step) => [step.title, step.href]),
    [
      ["Add your first client", "/contacts"],
      ["Create your first invoice", "/invoices"],
      ["Connect your payments", "/settings/integrations"],
      ["Set up your business details", "/settings?tab=business"],
    ],
  );
  for (const step of FIRST_RUN_STEP_COPY) {
    assert.ok(step.purpose.length > 10, `${step.key} needs a plain purpose line`);
  }
});

test("new, partly done, all done, established and hidden businesses follow real data", () => {
  const fresh = buildFirstRunChecklist(FRESH_RAW);
  assert.equal(fresh.visible, true);
  assert.equal(fresh.done, 0);
  assert.equal(fresh.total, 4);
  assert.equal(fresh.allDone, false);
  assert.deepEqual(fresh.steps.map((step) => step.done), [false, false, false, false]);

  const partly = buildFirstRunChecklist({
    ...FRESH_RAW,
    client_count: 1,
    currency_code: "USD",
  });
  assert.equal(partly.visible, true);
  assert.equal(partly.done, 2);
  assert.equal(partly.established, false);
  assert.deepEqual(partly.steps.map((step) => step.done), [true, false, false, true]);

  const allDone = buildFirstRunChecklist({
    ...FRESH_RAW,
    client_count: 1,
    invoice_count: 1,
    has_payment_key: true,
    currency_code: "PHP",
  });
  assert.equal(allDone.visible, false);
  assert.equal(allDone.done, 4);
  assert.equal(allDone.allDone, true);

  const established = buildFirstRunChecklist({
    ...FRESH_RAW,
    client_count: 2,
    invoice_count: 3,
  });
  assert.equal(established.visible, false);
  assert.equal(established.established, true);
  assert.equal(established.allDone, false);

  const hidden = buildFirstRunChecklist({ ...FRESH_RAW, hidden: true });
  assert.equal(hidden.visible, false);
  assert.equal(hidden.hidden, true);
});

test("the card shows four presses, Done on completed rows and Hide this with quiet styling", () => {
  const partly = buildFirstRunChecklist({
    ...FRESH_RAW,
    client_count: 1,
    currency_code: "USD",
  });
  const html = renderToStaticMarkup(
    createElement(FirstRunChecklist, { checklist: partly }),
  );

  for (const step of FIRST_RUN_STEP_COPY) {
    assert.ok(html.includes(step.title), step.title);
    assert.ok(html.includes(step.purpose), step.purpose);
    assert.ok(html.includes(`href="${step.href}"`), step.href);
  }
  assert.equal((html.match(/>Done</g) ?? []).length, 2);
  assert.ok(html.includes("Hide this"));
  assert.equal(html.includes("Dismiss"), false);
  assert.equal(html.includes("2 of 6 done"), false);
  assert.ok(html.includes("min-h-11"));
  assert.ok(html.includes("rounded-control"));
  assert.equal(html.toLowerCase().includes("shadow"), false);

  const hiddenHtml = renderToStaticMarkup(
    createElement(FirstRunChecklist, {
      checklist: buildFirstRunChecklist({
        ...FRESH_RAW,
        client_count: 1,
        invoice_count: 1,
        has_payment_key: true,
        currency_code: "USD",
      }),
    }),
  );
  assert.equal(hiddenHtml, "");

  const component = readFileSync("components/client/FirstRunChecklist.tsx", "utf8");
  assert.equal(component.includes("shadow"), false);
  assert.equal(component.includes("rounded-xl"), false);
  assert.match(component, /hideFirstRunChecklistAction/);
  assert.match(component, /Hide this|FIRST_RUN_CHECKLIST_COPY\.hide/);
});

test("the Dashboard, old checklist removal, migration and currency field are wired", () => {
  const page = readFileSync("app/(client)/dashboard/page.tsx", "utf8");
  const actions = readFileSync("app/(client)/dashboard/actions.ts", "utf8");
  const form = readFileSync("components/client/TenantSettingsForm.tsx", "utf8");
  const settingsActions = readFileSync("app/(client)/settings/actions.ts", "utf8");
  const migration = readFileSync(
    "supabase/migrations/20261223370000_dashboard_first_run_checklist.sql",
    "utf8",
  );

  assert.match(page, /import \{ FirstRunChecklist \}/);
  assert.match(page, /getFirstRunChecklist\(supabase\)/);
  assert.ok(page.indexOf("<FirstRunChecklistSection") < page.indexOf('aria-labelledby="dashboard-today-heading"'));
  assert.doesNotMatch(page, /SetupChecklist|workspace-setup|WorkspaceSetup/);
  assert.match(actions, /hideFirstRunChecklistAction/);
  assert.match(actions, /revalidatePath\("\/dashboard"\)/);
  assert.equal(existsSync("components/client/SetupChecklist.tsx"), false);
  assert.equal(existsSync("lib/db/workspace-setup.ts"), false);

  assert.match(migration, /add column if not exists first_run_checklist_hidden_at timestamptz/);
  assert.match(migration, /create or replace function public\.dashboard_first_run_summary\(\)/);
  assert.match(migration, /create or replace function public\.hide_first_run_checklist\(\)/);
  assert.match(migration, /security definer/);
  assert.match(migration, /c\.lifecycle = 'won'/);
  assert.match(migration, /c\.deleted_at is null/);
  assert.match(migration, /c\.archived_at is null/);
  assert.match(migration, /from public\.customer_invoices i/);
  assert.match(migration, /from public\.tenant_credentials tc/);
  assert.match(migration, /provider in \('stripe', 'paymongo', 'polar'\)/);
  assert.match(migration, /t\.first_run_checklist_hidden_at is not null/);
  assert.match(migration, /grant execute on function public\.dashboard_first_run_summary\(\)/);
  assert.match(migration, /grant execute on function public\.hide_first_run_checklist\(\)/);
  assert.match(migration, /notify pgrst, 'reload schema'/);

  assert.match(form, /label="Currency"[\s\S]*?name="currencyCode"[\s\S]*?options=\{currencyChoices\}/);
  assert.match(form, /hint="Used for invoices and money totals\."/);
  assert.match(settingsActions, /set_tenant_currency/);
  assert.match(settingsActions, /p_code: nextCurrency/);
});

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP first-run checklist database tests: Supabase environment is not set.");
} else {
  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const db = connectDatabase(databaseUrl);
  const stamp = Date.now();
  const tenantIds = [];
  const userIds = [];
  let sequence = 0;

  async function makeTenant(label, businessName, currencyCode = null) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: businessName,
        slug: `first-run-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "UTC",
        currency_code: currencyCode,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenantIds.push(data.id);
    return data.id;
  }

  async function makeOwner(tenantId, label) {
    const email = `first-run-${label}-${stamp}@example.com`;
    const password = `FirstRun-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    userIds.push(created.data.user.id);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({
        tenant_id: tenantId,
        active_tenant_id: tenantId,
        role: "client_admin",
        full_name: "First Run QA",
      })
      .eq("id", created.data.user.id);
    assert.equal(profile.error, null, String(profile.error));
    const client = createClient(url, anonKey, { auth: { persistSession: false } });
    const signed = await client.auth.signInWithPassword({ email, password });
    assert.equal(signed.error, null, String(signed.error));
    return { id: created.data.user.id, client };
  }

  async function addContact(tenantId, name, fields = {}) {
    sequence += 1;
    const lifecycle = fields.lifecycle ?? "won";
    const { error } = await service.from("contacts").insert({
      tenant_id: tenantId,
      name,
      phone: `+1555${String(stamp).slice(-5)}${sequence}`,
      source: "manual",
      lifecycle,
      won_at: lifecycle === "won" ? new Date().toISOString() : null,
      tags: [],
      booked: false,
      no_show: false,
      job_done: false,
      review_left: false,
      ...fields,
    });
    assert.equal(error, null, String(error));
  }

  async function addInvoice(tenantId) {
    sequence += 1;
    const { error } = await service.from("customer_invoices").insert({
      tenant_id: tenantId,
      number: `INV-FR-${stamp}-${sequence}`,
      issue_date: "2026-12-23",
      due_date: "2026-12-30",
      currency: "USD",
      state: "draft",
      total_cents: 5000,
    });
    assert.equal(error, null, String(error));
  }

  beforeAll(async () => {
    const migration = readFileSync(
      "supabase/migrations/20261223370000_dashboard_first_run_checklist.sql",
      "utf8",
    );
    await db.unsafe(migration);
    await db.unsafe(migration);
    await db.unsafe("notify pgrst, 'reload schema'");
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }, 90_000);

  afterAll(async () => {
    for (const userId of userIds) {
      await service.auth.admin.deleteUser(userId);
    }
    for (const tenantId of tenantIds) {
      await db`delete from public.audit_log where tenant_id = ${tenantId}`;
      await service.from("tenant_members").delete().eq("tenant_id", tenantId);
      await service.from("tenants").delete().eq("id", tenantId);
    }
    await db.close();
  });

  test("live summary covers new, partly done, all done and hidden states for one business", async () => {
    const anaTenant = await makeTenant("ana", "Ana Studio", null);
    const ana = await makeOwner(anaTenant, "ana");
    const benTenant = await makeTenant("ben", "Ben Workshop", null);
    const ben = await makeOwner(benTenant, "ben");

    const freshRead = await getFirstRunChecklist(ana.client);
    assert.equal(freshRead.ok, true, freshRead.ok ? "" : `${freshRead.error.code}: ${freshRead.error.message}`);
    if (freshRead.ok) {
      assert.equal(freshRead.data.done, 0);
      assert.equal(freshRead.data.visible, true);
    }

    await addContact(anaTenant, "Lead person", { lifecycle: "lead" });
    await addContact(anaTenant, "Archived client", { archived_at: new Date().toISOString() });
    await addContact(anaTenant, "Deleted client", { deleted_at: new Date().toISOString() });
    const leadRead = await getFirstRunChecklist(ana.client);
    assert.equal(leadRead.ok, true);
    if (leadRead.ok) {
      assert.equal(leadRead.data.steps[0].done, false, "leads and hidden contacts do not count as clients");
    }

    await addContact(anaTenant, "Ana Client");
    const currency = await ana.client.rpc("set_tenant_currency", { p_code: "USD" });
    assert.equal(currency.error, null, String(currency.error));
    const partlyRead = await getFirstRunChecklist(ana.client);
    assert.equal(partlyRead.ok, true);
    if (partlyRead.ok) {
      assert.equal(partlyRead.data.done, 2);
      assert.equal(partlyRead.data.visible, true);
      assert.deepEqual(partlyRead.data.steps.map((step) => step.done), [true, false, false, true]);
    }

    await addInvoice(anaTenant);
    const establishedRead = await getFirstRunChecklist(ana.client);
    assert.equal(establishedRead.ok, true);
    if (establishedRead.ok) {
      assert.equal(establishedRead.data.established, true);
      assert.equal(establishedRead.data.visible, false, "clients and invoices hide the card even before all four steps");
    }

    const credential = await service.from("tenant_credentials").insert({
      tenant_id: anaTenant,
      provider: "stripe",
      label: "Stripe",
      encrypted_value: "qa-stored-key",
    });
    assert.equal(credential.error, null, String(credential.error));
    const allDoneRead = await getFirstRunChecklist(ana.client);
    assert.equal(allDoneRead.ok, true);
    if (allDoneRead.ok) {
      assert.equal(allDoneRead.data.done, 4);
      assert.equal(allDoneRead.data.allDone, true);
      assert.equal(allDoneRead.data.visible, false);
    }

    const hiddenAt = await ben.client.rpc("hide_first_run_checklist");
    assert.equal(hiddenAt.error, null, String(hiddenAt.error));
    assert.ok(hiddenAt.data);
    const hiddenRead = await getFirstRunChecklist(ben.client);
    assert.equal(hiddenRead.ok, true);
    if (hiddenRead.ok) {
      assert.equal(hiddenRead.data.hidden, true);
      assert.equal(hiddenRead.data.visible, false);
      assert.equal(hiddenRead.data.steps[0].done, false, "Ben has no client of his own");
    }
    const hiddenAgain = await getFirstRunChecklist(ben.client);
    assert.equal(hiddenAgain.ok, true);
    if (hiddenAgain.ok) assert.equal(hiddenAgain.data.visible, false, "Hide this stays hidden after reload");
  });
}
