import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The workflow switch follows the mail into the app's own runner and the
 * shared mail gate. An off workflow sends nothing while another still sends,
 * and the master switch still stops every send.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP workflow switch enforcement: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
mock.module("server-only", () => ({}));

const { createAutomation, createAutomationRun, listAutomationRuns } = await import(
  "@/lib/db/automations"
);
const { saveEmailTemplate } = await import("@/lib/db/email-templates");
const { processDueAutomationRuns, runAutomationsForTrigger } = await import(
  "@/lib/automations-runner"
);
const { createTestProvider } = await import("@/lib/mail/providers/test");
const { sendMail } = await import("@/lib/mail/send");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const stamp = Date.now();

const SETTING_KEYS = [
  "mail_minute_limit",
  "mail_tenant_day_limit",
  "mail_plan_day_crm_system",
  "mail_plan_day_full_automate",
  "mail_global_day_limit",
  "mail_cost_micros",
  "mail_warn_percent",
  "mail_global_paused",
  "email_month_limit_crm_system",
];
const DEFAULTS = {
  mail_minute_limit: "10",
  mail_tenant_day_limit: "100",
  mail_plan_day_crm_system: "50",
  mail_plan_day_full_automate: "500",
  mail_global_day_limit: "30",
  mail_cost_micros: "250",
  mail_warn_percent: "80",
  mail_global_paused: "false",
  email_month_limit_crm_system: "1000",
};
const originalSettings = new Map();

let tenantId;
let templateId;
let bookingAutoId;
let leadAutoId;
let bookingContact;
let leadContact;
let bookingRun;
let leadRun;

async function setSetting(key, value) {
  const { error } = await service
    .from("system_settings")
    .upsert({ key, value }, { onConflict: "key" });
  assert.equal(error, null, String(error));
}

async function setSwitches(switches) {
  const { error } = await service
    .from("tenants")
    .update({ workflow_switches: switches })
    .eq("id", tenantId);
  assert.equal(error, null, String(error));
}

async function setMasterPaused(paused) {
  const { error } = await service
    .from("tenants")
    .update({ workflows_paused: paused })
    .eq("id", tenantId);
  assert.equal(error, null, String(error));
}

async function ledgerCount() {
  const { count, error } = await service
    .from("mail_send_ledger")
    .select("id", { count: "exact", head: true })
    .eq("tenant_id", tenantId);
  assert.equal(error, null, String(error));
  return count;
}

function draft() {
  return {
    from: { address: "shop@example.com", name: "Switch Shop" },
    to: ["customer@example.com"],
    subject: "Workflow mail",
    text: "Hello from the shop.",
  };
}

beforeAll(async () => {
  for (const file of [
    "20261211000300_mail_messages.sql",
    "20261211000500_mail_limits.sql",
    "20261211000600_reply_verification.sql",
    "20261211000700_quarantine_data.sql",
    "20261211000800_mail_outbox.sql",
    "20261211000900_mail_outbox_thread.sql",
    "20261211001400_claim_outbox_retry.sql",
    "20261217080000_automations.sql",
    "20261218030000_automation_run_log.sql",
    "20261218050000_automation_triggers.sql",
    "20261223200000_workflow_switches.sql",
  ]) {
    await db.unsafe(readFileSync(`supabase/migrations/${file}`, "utf8"));
  }
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const { data: settings } = await service
    .from("system_settings")
    .select("key, value")
    .in("key", SETTING_KEYS);
  for (const row of settings ?? []) originalSettings.set(row.key, row.value);
  for (const [key, value] of Object.entries(DEFAULTS)) await setSetting(key, value);

  const created = await service
    .from("tenants")
    .insert({
      business_name: `Workflow Switch QA ${stamp}`,
      slug: `workflow-switch-qa-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-7)}`,
      a2p_status: "not_required",
      timezone: "UTC",
      currency_code: "USD",
    })
    .select("id")
    .single();
  assert.equal(created.error, null, String(created.error));
  tenantId = created.data.id;

  const template = await saveEmailTemplate(service, tenantId, {
    name: `Switch template ${stamp}`,
    kind: "general",
    subject: "Hello {{customer.name}}",
    blocks: [{ type: "text", text: "A workflow message from {{business.name}}." }],
    accentColor: "#60a5fa",
    font: "sans",
  });
  assert.equal(template.ok, true, String(template.error));
  templateId = template.data.id;

  const makeContact = async (label) => {
    const row = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name: `Switch Person ${label}`,
        email: `switch-${label}-${stamp}@example.com`,
        phone: `+1555${String(stamp).slice(-5)}${label === "booking" ? "1" : "2"}`,
        source: "manual",
        notes: "",
      })
      .select("id, email")
      .single();
    assert.equal(row.error, null, String(row.error));
    return row.data;
  };
  bookingContact = await makeContact("booking");
  leadContact = await makeContact("lead");

  const booking = await createAutomation(service, tenantId, {
    name: "Booking switch automation",
    triggerType: "booking_created",
    delayMinutes: 0,
    steps: [{ action: "send_email", templateId }],
  });
  assert.equal(booking.ok, true, String(booking.error));
  bookingAutoId = booking.data.id;

  const lead = await createAutomation(service, tenantId, {
    name: "Lead switch automation",
    triggerType: "new_lead",
    delayMinutes: 0,
    steps: [{ action: "send_email", templateId }],
  });
  assert.equal(lead.ok, true, String(lead.error));
  leadAutoId = lead.data.id;

  const dueAt = "2026-12-20T10:00:00.000Z";
  const bookingRunSaved = await createAutomationRun(service, {
    tenantId,
    automationId: bookingAutoId,
    triggerType: "booking_created",
    sourceRecordId: crypto.randomUUID(),
    contactId: bookingContact.id,
    stepIndex: 0,
    action: { action: "send_email", templateId },
    dueAt,
  });
  assert.equal(bookingRunSaved.ok, true, String(bookingRunSaved.error));
  assert.ok(bookingRunSaved.data);
  bookingRun = bookingRunSaved.data;

  const leadRunSaved = await createAutomationRun(service, {
    tenantId,
    automationId: leadAutoId,
    triggerType: "new_lead",
    sourceRecordId: crypto.randomUUID(),
    contactId: leadContact.id,
    stepIndex: 0,
    action: { action: "send_email", templateId },
    dueAt,
  });
  assert.equal(leadRunSaved.ok, true, String(leadRunSaved.error));
  assert.ok(leadRunSaved.data);
  leadRun = leadRunSaved.data;
}, 90_000);

afterAll(async () => {
  if (tenantId) {
    for (const table of [
      "automation_runs",
      "automations",
      "email_templates",
      "contacts",
      "mail_outbox",
      "mail_send_ledger",
      "mail_messages",
      "health_events",
      "audit_log",
    ]) {
      await service.from(table).delete().eq("tenant_id", tenantId);
    }
    await service.from("tenants").delete().eq("id", tenantId);
  }
  for (const key of SETTING_KEYS) {
    if (originalSettings.has(key)) await setSetting(key, originalSettings.get(key));
    else await service.from("system_settings").delete().eq("key", key);
  }
  await db.close();
}, 90_000);

test("an off workflow sends nothing in the daily runner while another still sends", async () => {
  await setSwitches({ "pr-axis-appointment-confirm": false });
  const provider = createTestProvider({ ok: true, providerMessageId: "switch-lead-1" });

  const blockedEvent = await runAutomationsForTrigger(
    service,
    {
      tenantId,
      triggerType: "booking_created",
      sourceRecordId: crypto.randomUUID(),
      contactId: bookingContact.id,
    },
    { provider, from: "noreply@example.com", now: new Date("2026-12-21T10:00:00.000Z") },
  );
  assert.equal(blockedEvent.created, 0, "the off workflow starts no run");
  assert.equal(provider.calls.length, 0);

  const processed = await processDueAutomationRuns(service, {
    provider,
    from: "noreply@example.com",
    now: new Date("2026-12-21T10:00:00.000Z"),
  });
  assert.equal(processed.ran, true);
  assert.equal(provider.calls.length, 1, "only the workflow that is on sends");
  assert.deepEqual(provider.calls[0].envelope.to, [leadContact.email]);
  assert.equal(await ledgerCount(), 1);

  const bookingRuns = await listAutomationRuns(service, tenantId, bookingAutoId);
  assert.equal(bookingRuns.ok, true, String(bookingRuns.error));
  const bookingRow = bookingRuns.data.find((row) => row.id === bookingRun.id);
  assert.equal(bookingRow?.status, "skipped");
  assert.match(bookingRow?.error ?? "", /off/i);

  const leadRuns = await listAutomationRuns(service, tenantId, leadAutoId);
  assert.equal(leadRuns.ok, true, String(leadRuns.error));
  const leadRow = leadRuns.data.find((row) => row.id === leadRun.id);
  assert.equal(leadRow?.status, "ok");
});

test("the master switch still stops every in-app send and the mail gate", async () => {
  await setSwitches({
    "pr-axis-appointment-confirm": true,
    "pr-axis-instant-reply": true,
    "pr-axis-missed-call": true,
  });
  await setMasterPaused(true);

  const pending = await createAutomationRun(service, {
    tenantId,
    automationId: leadAutoId,
    triggerType: "new_lead",
    sourceRecordId: crypto.randomUUID(),
    contactId: leadContact.id,
    stepIndex: 0,
    action: { action: "send_email", templateId },
    dueAt: "2026-12-20T10:00:00.000Z",
  });
  assert.equal(pending.ok, true, String(pending.error));
  assert.ok(pending.data);

  const provider = createTestProvider({ ok: true, providerMessageId: "master-1" });
  const beforeLedger = await ledgerCount();
  await processDueAutomationRuns(service, {
    provider,
    from: "noreply@example.com",
    now: new Date("2026-12-21T10:00:00.000Z"),
  });
  const event = await runAutomationsForTrigger(
    service,
    {
      tenantId,
      triggerType: "new_lead",
      sourceRecordId: crypto.randomUUID(),
      contactId: leadContact.id,
    },
    { provider, from: "noreply@example.com", now: new Date("2026-12-21T10:00:00.000Z") },
  );
  assert.equal(event.created, 0);
  assert.equal(provider.calls.length, 0);

  const masterMail = await sendMail(
    service,
    {
      tenantId,
      reason: "automation",
      workflowId: "pr-axis-missed-call",
      messageKey: `master-${stamp}`,
      draft: draft(),
    },
    { provider },
  );
  assert.equal(masterMail.ok, false);
  assert.equal(masterMail.reason, "paused");
  assert.equal(provider.calls.length, 0);
  assert.equal(await ledgerCount(), beforeLedger);

  const runs = await listAutomationRuns(service, tenantId, leadAutoId);
  assert.equal(runs.ok, true, String(runs.error));
  assert.equal(runs.data.find((row) => row.id === pending.data.id)?.status, "skipped");
});

test("the mail gate honours one workflow switch while another workflow still sends", async () => {
  await setMasterPaused(false);
  await setSwitches({
    "pr-axis-appointment-confirm": true,
    "pr-axis-instant-reply": true,
    "pr-axis-missed-call": true,
    "pr-axis-review-request": false,
  });

  const provider = createTestProvider({ ok: true, providerMessageId: "gate-1" });
  const beforeLedger = await ledgerCount();

  const review = await sendMail(
    service,
    {
      tenantId,
      reason: "automation",
      workflowId: "pr-axis-review-request",
      messageKey: `review-off-${stamp}`,
      draft: draft(),
    },
    { provider },
  );
  assert.equal(review.ok, false);
  assert.equal(review.reason, "paused");
  assert.match(review.message, /workflow is off/i);
  assert.equal(provider.calls.length, 0);
  assert.equal(await ledgerCount(), beforeLedger);

  const missed = await sendMail(
    service,
    {
      tenantId,
      reason: "automation",
      workflowId: "pr-axis-missed-call",
      messageKey: `missed-on-${stamp}`,
      draft: draft(),
    },
    { provider },
  );
  assert.equal(missed.ok, true, JSON.stringify(missed));
  assert.equal(provider.calls.length, 1);
  assert.equal(await ledgerCount(), beforeLedger + 1);

  const ask = readFileSync("app/(client)/reviews/ask.ts", "utf8");
  assert.match(ask, /workflowId: "pr-axis-review-request"/);
});
