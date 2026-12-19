import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Visit reminder automation. A booking schedules one reminder a chosen number
 * of hours before the visit. The cron sends it once when due, and skips a visit
 * that is cancelled, already past, too soon for the notice or missing mail setup.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP visit reminder test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const { AUTOMATION_SKIP_COPY, automationSummary, validateAutomationInput } = await import(
  "@/lib/automations"
);
const { createAutomation, listAutomationRunLogRows, listAutomationRuns } = await import(
  "@/lib/db/automations"
);
const { saveEmailTemplate } = await import("@/lib/db/email-templates");
const {
  processDueAutomationRuns,
  rescheduleVisitRemindersForAppointment,
  runAutomationsForTrigger,
} = await import("@/lib/automations-runner");
const { buildAutomationRunLog } = await import("@/lib/automation-run-log");
const { createTestProvider } = await import("@/lib/mail/providers/test");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const stamp = Date.now();
const tenants = [];
const MAIL_SETTINGS = [
  "mail_minute_limit",
  "mail_tenant_day_limit",
  "mail_plan_day_crm_system",
  "mail_plan_day_full_automate",
  "mail_global_day_limit",
  "mail_cost_micros",
  "mail_warn_percent",
  "mail_global_paused",
];
const MAIL_DEFAULTS = {
  mail_minute_limit: "10",
  mail_tenant_day_limit: "100",
  mail_plan_day_crm_system: "50",
  mail_plan_day_full_automate: "500",
  mail_global_day_limit: "30",
  mail_cost_micros: "250",
  mail_warn_percent: "80",
  mail_global_paused: "false",
};
const savedMailSettings = new Map();

function at(iso) {
  return new Date(iso);
}

async function makeTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Visit Reminder QA ${label}`,
      slug: `visit-reminder-qa-${stamp}-${label}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${tenants.length + 1}`,
      a2p_status: "not_required",
      timezone: "Asia/Manila",
      currency_code: "USD",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data.id;
}

async function makeContact(tenantId, label) {
  const { data, error } = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name: `Visit Reminder Person ${label}`,
      email: `visit-reminder-${stamp}-${label}@example.com`,
      phone: `+1555${String(stamp).slice(-5)}${tenants.length}`,
      source: "manual",
      notes: "",
    })
    .select("id, email")
    .single();
  assert.equal(error, null, String(error));
  return data;
}

async function makeTemplate(tenantId, label) {
  const saved = await saveEmailTemplate(service, tenantId, {
    name: `Visit reminder template ${label}`,
    kind: "general",
    subject: "See you soon, {{customer.name}}",
    blocks: [{ type: "text", text: "This is a reminder from {{business.name}}." }],
    accentColor: "#60a5fa",
    font: "sans",
  });
  assert.equal(saved.ok, true, String(saved.error));
  return saved.data;
}

async function makeAutomation(tenantId, templateId, hours, name = "Visit reminder") {
  const saved = await createAutomation(service, tenantId, {
    name,
    triggerType: "visit_coming_up",
    delayMinutes: 0,
    visitHoursBefore: hours,
    steps: [{ action: "send_email", templateId }],
  });
  assert.equal(saved.ok, true, String(saved.error));
  return saved.data;
}

async function makeVisit(tenantId, contactId, startsAt, overrides = {}) {
  const starts = new Date(startsAt);
  const { data, error } = await service
    .from("appointments")
    .insert({
      tenant_id: tenantId,
      contact_id: contactId,
      title: "Reminder visit",
      starts_at: starts.toISOString(),
      ends_at: new Date(starts.getTime() + 30 * 60_000).toISOString(),
      status: "booked",
      is_test: false,
      meeting_method: { id: "phone", label: "Phone call", details: "" },
      ...overrides,
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

async function schedule(tenantId, contactId, appointmentId, now, extra = {}) {
  return runAutomationsForTrigger(
    service,
    {
      tenantId,
      triggerType: "visit_coming_up",
      sourceRecordId: appointmentId,
      contactId,
    },
    { from: "noreply@example.com", now, ...extra },
  );
}

function callsTo(provider, email) {
  return provider.calls.filter((call) => call.envelope.to.includes(email));
}

async function runLogFor(tenantId, automationId) {
  const rows = await listAutomationRunLogRows(service, tenantId, 50);
  assert.equal(rows.ok, true, String(rows.error));
  return buildAutomationRunLog({
    rows: rows.data,
    automationNames: { [automationId]: "Visit reminder" },
    templateNames: {},
    timeZone: "Asia/Manila",
    limit: 50,
  });
}

beforeAll(async () => {
  await db.unsafe(readFileSync("supabase/migrations/20261217080000_automations.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261218030000_automation_run_log.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261218050000_automation_triggers.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261218100000_visit_reminder_trigger.sql", "utf8"));
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const mailSettings = await service
    .from("system_settings")
    .select("key, value")
    .in("key", MAIL_SETTINGS);
  for (const row of mailSettings.data ?? []) savedMailSettings.set(row.key, row.value);
  for (const [key, value] of Object.entries(MAIL_DEFAULTS)) {
    await service.from("system_settings").upsert({ key, value }, { onConflict: "key" });
  }
}, 90_000);

afterAll(async () => {
  for (const [key, value] of savedMailSettings) {
    await service.from("system_settings").upsert({ key, value }, { onConflict: "key" });
  }
  for (const tenantId of tenants) {
    await service.from("mail_outbox").delete().eq("tenant_id", tenantId);
    await service.from("mail_send_ledger").delete().eq("tenant_id", tenantId);
    await service.from("mail_messages").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
  }
  for (const tenantId of tenants) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
}, 90_000);

test("validation uses the default 24 hours and accepts 2 hours", () => {
  const parsed = validateAutomationInput({
    name: "Visit reminder",
    triggerType: "visit_coming_up",
    delayMinutes: 0,
    visitHoursBefore: 2,
    steps: [{ action: "add_note", text: "Reminder." }],
  });
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.visitHoursBefore, 2);
    assert.equal(
      automationSummary(parsed.data, {}),
      "Visit coming up, 2 hours before the visit: Add note: Reminder.",
    );
  }
});

test("a due reminder sends once before the visit in the business timezone", async () => {
  const tenantId = await makeTenant("due");
  const contact = await makeContact(tenantId, "due");
  const template = await makeTemplate(tenantId, "due");
  const automation = await makeAutomation(tenantId, template.id, 24);
  // 10:00 in Asia/Manila on 9 Jan, visit 10:00 on 11 Jan, reminder due 10:00 on 10 Jan.
  const now = at("2027-01-09T02:00:00.000Z");
  const visitStart = at("2027-01-11T02:00:00.000Z");
  const due = at("2027-01-10T02:00:00.000Z");
  const visitId = await makeVisit(tenantId, contact.id, visitStart);
  const provider = createTestProvider({ ok: true, providerMessageId: "visit-due-1" });

  assert.equal(Number.isFinite(now.getTime()), true);
  const scheduled = await schedule(tenantId, contact.id, visitId, now, { provider });
  assert.equal(scheduled.created, 1);
  assert.equal(provider.calls.length, 0, "scheduling does not send before the reminder time");

  let runs = await listAutomationRuns(service, tenantId, automation.id);
  assert.equal(runs.ok, true, String(runs.error));
  assert.equal(runs.data.length, 1);
  assert.equal(runs.data[0].status, "pending");
  assert.equal(new Date(runs.data[0].dueAt).toISOString(), due.toISOString());
  assert.equal(new Date(runs.data[0].originalDueAt).toISOString(), due.toISOString());

  const early = await processDueAutomationRuns(service, {
    now: new Date(due.getTime() - 60_000),
    provider,
    from: "noreply@example.com",
  });
  assert.equal(early.ok >= 0, true);
  assert.equal(callsTo(provider, contact.email).length, 0, "not due yet");

  const sent = await processDueAutomationRuns(service, {
    now: new Date(due.getTime() + 15 * 60_000),
    provider,
    from: "noreply@example.com",
  });
  assert.equal(sent.ok >= 1, true);
  assert.equal(callsTo(provider, contact.email).length, 1);

  runs = await listAutomationRuns(service, tenantId, automation.id);
  assert.equal(runs.data.length, 1);
  assert.equal(runs.data[0].status, "ok");
  assert.equal(runs.data[0].triggerType, "visit_coming_up");
  assert.equal(runs.data[0].sourceRecordId, visitId);

  const again = await processDueAutomationRuns(service, {
    now: new Date(due.getTime() + 30 * 60_000),
    provider,
    from: "noreply@example.com",
  });
  assert.equal(again.ran, true);
  assert.equal(callsTo(provider, contact.email).length, 1, "the reminder sends at most once");

  const retry = await schedule(tenantId, contact.id, visitId, now, { provider });
  assert.equal(retry.created, 0, "a repeated booking trigger creates no second run");
  assert.equal(callsTo(provider, contact.email).length, 1);

  const log = await runLogFor(tenantId, automation.id);
  assert.equal(log.entries.length, 1);
  assert.equal(log.entries[0].trigger, "Visit coming up");
  assert.equal(log.entries[0].result, "Successful");
  assert.match(log.entries[0].steps[0].text, /Sent the template email/);
});

test("a visit sooner than the notice is skipped and never sent late", async () => {
  const tenantId = await makeTenant("soon");
  const contact = await makeContact(tenantId, "soon");
  const template = await makeTemplate(tenantId, "soon");
  const automation = await makeAutomation(tenantId, template.id, 24);
  // 10:00 in Manila, visit at 13:00 the same day, less than 24 hours away.
  const now = at("2027-01-12T02:00:00.000Z");
  const visitStart = at("2027-01-12T05:00:00.000Z");
  const visitId = await makeVisit(tenantId, contact.id, visitStart);
  const provider = createTestProvider({ ok: true, providerMessageId: "visit-soon-1" });

  const summary = await schedule(tenantId, contact.id, visitId, now, { provider });
  assert.equal(summary.created, 1);
  assert.equal(summary.skipped, 1);
  assert.equal(provider.calls.length, 0);

  const runs = await listAutomationRuns(service, tenantId, automation.id);
  assert.equal(runs.ok, true, String(runs.error));
  assert.equal(runs.data.length, 1);
  assert.equal(runs.data[0].status, "skipped");
  assert.equal(runs.data[0].error, AUTOMATION_SKIP_COPY.visitSoon);

  const cron = await processDueAutomationRuns(service, {
    now: new Date(now.getTime() + 15 * 60_000),
    provider,
    from: "noreply@example.com",
  });
  assert.equal(cron.ran, true);
  assert.equal(callsTo(provider, contact.email).length, 0, "no late reminder");

  const log = await runLogFor(tenantId, automation.id);
  assert.equal(log.entries.length, 1);
  assert.equal(log.entries[0].result, "Failed");
  assert.equal(log.entries[0].reason, AUTOMATION_SKIP_COPY.visitSoon);
  assert.equal(log.entries[0].steps[0].text, `Skipped: ${AUTOMATION_SKIP_COPY.visitSoon}`);
});

test("a cancelled visit gets no reminder and logs the skip", async () => {
  const tenantId = await makeTenant("cancelled");
  const contact = await makeContact(tenantId, "cancelled");
  const template = await makeTemplate(tenantId, "cancelled");
  const automation = await makeAutomation(tenantId, template.id, 24);
  const now = at("2027-01-13T02:00:00.000Z");
  const visitStart = at("2027-01-15T02:00:00.000Z");
  const due = at("2027-01-14T02:00:00.000Z");
  const visitId = await makeVisit(tenantId, contact.id, visitStart);
  const provider = createTestProvider({ ok: true, providerMessageId: "visit-cancel-1" });

  const scheduled = await schedule(tenantId, contact.id, visitId, now, { provider });
  assert.equal(scheduled.created, 1);
  const cancelled = await service
    .from("appointments")
    .update({ status: "cancelled" })
    .eq("tenant_id", tenantId)
    .eq("id", visitId);
  assert.equal(cancelled.error, null, String(cancelled.error));

  await processDueAutomationRuns(service, {
    now: new Date(due.getTime() + 15 * 60_000),
    provider,
    from: "noreply@example.com",
  });
  assert.equal(callsTo(provider, contact.email).length, 0);

  const runs = await listAutomationRuns(service, tenantId, automation.id);
  assert.equal(runs.ok, true, String(runs.error));
  assert.equal(runs.data[0].status, "skipped");
  assert.equal(runs.data[0].error, AUTOMATION_SKIP_COPY.visitCancelled);

  const log = await runLogFor(tenantId, automation.id);
  assert.equal(log.entries.length, 1);
  assert.equal(log.entries[0].reason, AUTOMATION_SKIP_COPY.visitCancelled);
});

test("an already past visit gets no reminder and logs the skip", async () => {
  const tenantId = await makeTenant("past");
  const contact = await makeContact(tenantId, "past");
  const template = await makeTemplate(tenantId, "past");
  const automation = await makeAutomation(tenantId, template.id, 24);
  // 10:00 in Manila, visit at 13:00 the next day, reminder due at 13:00 today.
  const now = at("2027-01-16T02:00:00.000Z");
  const visitStart = at("2027-01-17T05:00:00.000Z");
  const due = at("2027-01-16T05:00:00.000Z");
  const visitId = await makeVisit(tenantId, contact.id, visitStart);
  const provider = createTestProvider({ ok: true, providerMessageId: "visit-past-1" });

  const scheduled = await schedule(tenantId, contact.id, visitId, now, { provider });
  assert.equal(scheduled.created, 1);
  await processDueAutomationRuns(service, {
    now: new Date(visitStart.getTime() + 30 * 60_000),
    provider,
    from: "noreply@example.com",
  });
  assert.equal(callsTo(provider, contact.email).length, 0);

  const runs = await listAutomationRuns(service, tenantId, automation.id);
  assert.equal(runs.ok, true, String(runs.error));
  assert.equal(runs.data[0].status, "skipped");
  assert.equal(runs.data[0].error, AUTOMATION_SKIP_COPY.visitPast);
  assert.ok(new Date(due).getTime() < visitStart.getTime());
});

test("no mail sending setup skips the reminder with a plain run log line", async () => {
  const tenantId = await makeTenant("no-mail");
  const contact = await makeContact(tenantId, "no-mail");
  const template = await makeTemplate(tenantId, "no-mail");
  const automation = await makeAutomation(tenantId, template.id, 24);
  const now = at("2027-02-01T02:00:00.000Z");
  const visitStart = at("2027-02-03T02:00:00.000Z");
  const due = at("2027-02-02T02:00:00.000Z");
  const visitId = await makeVisit(tenantId, contact.id, visitStart);

  const scheduled = await schedule(tenantId, contact.id, visitId, now);
  assert.equal(scheduled.created, 1);

  const originalFrom = process.env.PLATFORM_EMAIL_FROM;
  delete process.env.PLATFORM_EMAIL_FROM;
  try {
    await processDueAutomationRuns(service, {
      now: new Date(due.getTime() + 15 * 60_000),
    });
  } finally {
    if (originalFrom === undefined) delete process.env.PLATFORM_EMAIL_FROM;
    else process.env.PLATFORM_EMAIL_FROM = originalFrom;
  }

  const runs = await listAutomationRuns(service, tenantId, automation.id);
  assert.equal(runs.ok, true, String(runs.error));
  assert.equal(runs.data[0].status, "skipped");
  assert.equal(runs.data[0].error, AUTOMATION_SKIP_COPY.mailNotSetUp);

  const log = await runLogFor(tenantId, automation.id);
  assert.equal(log.entries.length, 1);
  assert.equal(log.entries[0].result, "Failed");
  assert.equal(log.entries[0].reason, AUTOMATION_SKIP_COPY.mailNotSetUp);
  assert.equal(log.entries[0].steps[0].text, `Skipped: ${AUTOMATION_SKIP_COPY.mailNotSetUp}`);
});

test("moving a pending reminder updates its due time and keeps one send per visit", async () => {
  const tenantId = await makeTenant("move");
  const contact = await makeContact(tenantId, "move");
  const template = await makeTemplate(tenantId, "move");
  const automation = await makeAutomation(tenantId, template.id, 24);
  const now = at("2027-03-01T02:00:00.000Z");
  const originalStart = at("2027-03-03T02:00:00.000Z");
  const movedStart = at("2027-03-04T02:00:00.000Z");
  const visitId = await makeVisit(tenantId, contact.id, originalStart);
  const provider = createTestProvider({ ok: true, providerMessageId: "visit-move-1" });

  const scheduled = await schedule(tenantId, contact.id, visitId, now, { provider });
  assert.equal(scheduled.created, 1);
  const moved = await service
    .from("appointments")
    .update({
      starts_at: movedStart.toISOString(),
      ends_at: new Date(movedStart.getTime() + 30 * 60_000).toISOString(),
    })
    .eq("tenant_id", tenantId)
    .eq("id", visitId);
  assert.equal(moved.error, null, String(moved.error));
  await rescheduleVisitRemindersForAppointment(service, {
    tenantId,
    appointmentId: visitId,
    now,
  });

  const runs = await listAutomationRuns(service, tenantId, automation.id);
  assert.equal(runs.ok, true, String(runs.error));
  assert.equal(runs.data.length, 1);
  assert.equal(runs.data[0].status, "pending");
  assert.equal(
    new Date(runs.data[0].dueAt).toISOString(),
    at("2027-03-03T02:00:00.000Z").toISOString(),
  );

  await processDueAutomationRuns(service, {
    now: at("2027-03-03T02:15:00.000Z"),
    provider,
    from: "noreply@example.com",
  });
  assert.equal(callsTo(provider, contact.email).length, 1, "the moved reminder sends at its new time");
});

test("moving a pending reminder to another customer sends to the new customer only", async () => {
  const tenantId = await makeTenant("move-contact");
  const oldContact = await makeContact(tenantId, "move-old");
  const newContact = await makeContact(tenantId, "move-new");
  const template = await makeTemplate(tenantId, "move-contact");
  const automation = await makeAutomation(tenantId, template.id, 24);
  const now = at("2027-03-05T02:00:00.000Z");
  const start = at("2027-03-07T02:00:00.000Z");
  const visitId = await makeVisit(tenantId, oldContact.id, start);
  const provider = createTestProvider({ ok: true, providerMessageId: "visit-move-contact-1" });

  const scheduled = await schedule(tenantId, oldContact.id, visitId, now, { provider });
  assert.equal(scheduled.created, 1);
  const moved = await service
    .from("appointments")
    .update({ contact_id: newContact.id })
    .eq("tenant_id", tenantId)
    .eq("id", visitId);
  assert.equal(moved.error, null, String(moved.error));
  await rescheduleVisitRemindersForAppointment(service, {
    tenantId,
    appointmentId: visitId,
    now,
  });

  const runs = await listAutomationRuns(service, tenantId, automation.id);
  assert.equal(runs.ok, true, String(runs.error));
  assert.equal(runs.data.length, 1);
  assert.equal(runs.data[0].status, "pending");
  assert.equal(runs.data[0].contactId, newContact.id);

  await processDueAutomationRuns(service, {
    now: at("2027-03-06T02:15:00.000Z"),
    provider,
    from: "noreply@example.com",
  });
  assert.equal(callsTo(provider, oldContact.email).length, 0, "the old customer gets no reminder");
  assert.equal(callsTo(provider, newContact.email).length, 1, "the new customer gets the reminder");
});
