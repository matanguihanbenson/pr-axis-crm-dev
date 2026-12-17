import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Slice 1 of in-app automations: validation, tenant-scoped table readers and
 * writers, the idempotent runner, tenant scope, inactive skips, plan limits and
 * the held-mail path when the provider refuses a message.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP automations test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const {
  AUTOMATION_FORM,
  AUTOMATION_TEMPLATES,
  AUTOMATION_TRIGGER_OPTIONS,
  TEMPLATE_REQUIRED_MESSAGE,
  allowedAutomationTemplates,
  automationNameTaken,
  automationSummary,
  templateFormValues,
  triggerPlanGateNote,
  validateAutomationInput,
} = await import("@/lib/automations");
const {
  createAutomation,
  deleteAutomation,
  listAutomationRunLogRows,
  listAutomationRuns,
  listAutomationStageChoices,
  listAutomations,
  setAutomationActive,
  updateAutomation,
} = await import("@/lib/db/automations");
const { saveEmailTemplate } = await import("@/lib/db/email-templates");
const { processDueAutomationRuns, runAutomationsForTrigger } = await import(
  "@/lib/automations-runner"
);
const { buildAutomationRunLog } = await import("@/lib/automation-run-log");
const { createTestProvider } = await import("@/lib/mail/providers/test");

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const stamp = Date.now();
const password = `Automations-${stamp}`;
const tenants = {};
const userIds = [];
const clients = {};
let originalEmailLimit = null;
let emailLimitExisted = false;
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

async function createTenant(label, plan = "crm_system", timeZone = null) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Automation QA ${label}`,
      slug: `automation-qa-${stamp}-${label}`,
      status: "active",
      plan,
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-6)}${Object.keys(tenants).length + 1}`,
      a2p_status: "not_required",
      ...(timeZone ? { timezone: timeZone } : {}),
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  tenants[label] = data.id;
  return data.id;
}

async function createOwner(tenantId, label) {
  const email = `automation-${stamp}-${label}@example.com`;
  const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(created.error, null, String(created.error));
  userIds.push(created.data.user.id);

  const member = await service
    .from("tenant_members")
    .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
  assert.equal(member.error, null, String(member.error));

  const profile = await service
    .from("profiles")
    .update({ tenant_id: tenantId, active_tenant_id: tenantId })
    .eq("id", created.data.user.id);
  assert.equal(profile.error, null, String(profile.error));

  const signed = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signIn = await signed.auth.signInWithPassword({ email, password });
  assert.equal(signIn.error, null, String(signIn.error));
  clients[label] = signed;
  return signed;
}

async function ensureStages(tenantId, count) {
  const read = async () => {
    const result = await service
      .from("pipeline_stages")
      .select("id, pipeline_id, name")
      .eq("tenant_id", tenantId)
      .order("position", { ascending: true })
      .order("id", { ascending: true });
    assert.equal(result.error, null, String(result.error));
    return result.data ?? [];
  };
  let stages = await read();
  if (stages.length < count) {
    const pipeline = await service
      .from("pipelines")
      .select("id")
      .eq("tenant_id", tenantId)
      .order("position", { ascending: true })
      .limit(1)
      .single();
    assert.equal(pipeline.error, null, String(pipeline.error));
    for (let index = stages.length; index < count; index += 1) {
      const added = await service.from("pipeline_stages").insert({
        tenant_id: tenantId,
        pipeline_id: pipeline.data.id,
        name: `Automation stage ${stamp} ${index}`,
        position: 100 + index,
      });
      assert.equal(added.error, null, String(added.error));
    }
    stages = await read();
  }
  assert.ok(stages.length >= count);
  return stages;
}

async function createContact(tenantId, label) {
  const { data, error } = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name: `Automation Person ${label}`,
      phone: `+1555${String(stamp).slice(-6)}${Object.keys(tenants).length}${label}`,
      email: `automation-person-${stamp}-${label}@example.com`,
      source: "manual",
      notes: "Existing note",
    })
    .select("id, email")
    .single();
  assert.equal(error, null, String(error));
  return data;
}

async function restoreEmailLimit() {
  if (emailLimitExisted) {
    const result = await service
      .from("system_settings")
      .upsert(
        { key: "email_month_limit_crm_system", value: originalEmailLimit },
        { onConflict: "key" },
      );
    assert.equal(result.error, null, String(result.error));
  } else {
    const result = await service
      .from("system_settings")
      .delete()
      .eq("key", "email_month_limit_crm_system");
    assert.equal(result.error, null, String(result.error));
  }
}

async function templateFor(tenantId, label) {
  const saved = await saveEmailTemplate(service, tenantId, {
    name: `Automation template ${label}`,
    kind: "general",
    subject: "Hello {{customer.name}}",
    blocks: [{ type: "text", text: "Welcome from {{business.name}}." }],
    accentColor: "#60a5fa",
    font: "sans",
  });
  assert.equal(saved.ok, true, String(saved.error));
  return saved.data;
}

beforeAll(async () => {
  await db.unsafe(readFileSync("supabase/migrations/20261217080000_automations.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261218030000_automation_run_log.sql", "utf8"));
  await db.unsafe(readFileSync("supabase/migrations/20261218050000_automation_triggers.sql", "utf8"));
  await db.unsafe("notify pgrst, 'reload schema'");
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const limit = await service
    .from("system_settings")
    .select("key, value")
    .eq("key", "email_month_limit_crm_system")
    .maybeSingle();
  emailLimitExisted = Boolean(limit.data);
  originalEmailLimit = limit.data?.value ?? null;

  const mailSettings = await service
    .from("system_settings")
    .select("key, value")
    .in("key", MAIL_SETTINGS);
  for (const row of mailSettings.data ?? []) savedMailSettings.set(row.key, row.value);
  for (const [key, value] of Object.entries(MAIL_DEFAULTS)) {
    await service.from("system_settings").upsert({ key, value }, { onConflict: "key" });
  }

  await createTenant("a");
  await createTenant("b");
  await createTenant("starter", "starter");
  await createTenant("quiet", "crm_system", "Asia/Manila");
  await createOwner(tenants.a, "a");
  await createOwner(tenants.b, "b");
}, 90_000);

afterAll(async () => {
  for (const key of Object.keys(clients)) {
    if (clients[key]) await clients[key].auth.signOut();
  }
  await restoreEmailLimit();
  for (const [key, value] of savedMailSettings) {
    await service.from("system_settings").upsert({ key, value }, { onConflict: "key" });
  }
  for (const tenantId of Object.values(tenants)) {
    await service.from("mail_outbox").delete().eq("tenant_id", tenantId);
    await service.from("mail_send_ledger").delete().eq("tenant_id", tenantId);
    await service.from("mail_messages").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
  }
  for (const userId of userIds) await service.auth.admin.deleteUser(userId);
  for (const tenantId of Object.values(tenants)) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
}, 90_000);

test("form validation checks name, steps, note text and the template line", () => {
  const missingName = validateAutomationInput({
    name: "  ",
    triggerType: "new_lead",
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "Call back" }],
  });
  assert.equal(missingName.ok, false);
  if (!missingName.ok) assert.equal(missingName.errors.name, "Add a name for this automation.");

  const noSteps = validateAutomationInput({
    name: "Welcome",
    triggerType: "new_lead",
    delayMinutes: 0,
    steps: [],
  });
  assert.equal(noSteps.ok, false);
  if (!noSteps.ok) assert.equal(noSteps.errors.steps, "Add at least one step before you save.");

  const noTemplate = validateAutomationInput({
    name: "Welcome",
    triggerType: "new_lead",
    delayMinutes: 0,
    steps: [{ action: "send_email", templateId: "" }],
  });
  assert.equal(noTemplate.ok, false);
  if (!noTemplate.ok) {
    assert.equal(noTemplate.errors["steps.0.templateId"], TEMPLATE_REQUIRED_MESSAGE);
  }

  const noNote = validateAutomationInput({
    name: "Welcome",
    triggerType: "booking_created",
    delayMinutes: 15,
    steps: [{ action: "add_note", text: "   " }],
  });
  assert.equal(noNote.ok, false);
  if (!noNote.ok) assert.equal(noNote.errors["steps.0.text"], "Add the note text before you save.");

  const good = validateAutomationInput({
    name: "Welcome",
    triggerType: "deal_won",
    delayMinutes: 15,
    steps: [
      { action: "send_email", templateId: "11111111-1111-4111-8111-111111111111" },
      { action: "add_note", text: "Send the welcome pack." },
    ],
  });
  assert.equal(good.ok, true);
});

test("new triggers have plain names and deal stage changed requires a stage", () => {
  const options = Object.fromEntries(
    AUTOMATION_TRIGGER_OPTIONS.map((option) => [option.value, option]),
  );
  assert.equal(options.quote_accepted.label, "Quote accepted");
  assert.equal(options.invoice_paid.label, "Invoice paid");
  assert.equal(options.booking_created.label, "Booking confirmed");
  assert.equal(options.deal_stage_changed.label, "Deal stage changed");
  assert.equal(options.deal_stage_changed.needsStage, true);
  assert.equal(options.quote_accepted.needsStage, false);

  const moveWithoutStage = validateAutomationInput({
    name: "Stage move",
    triggerType: "deal_stage_changed",
    triggerStageId: null,
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "Stage changed." }],
  });
  assert.equal(moveWithoutStage.ok, false);
  if (!moveWithoutStage.ok) {
    assert.equal(moveWithoutStage.errors.triggerStageId, "Pick a stage for this trigger.");
  }

  const stageId = "22222222-2222-4222-8222-222222222222";
  const moveWithStage = validateAutomationInput({
    name: "Stage move",
    triggerType: "deal_stage_changed",
    triggerStageId: stageId,
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "Stage changed." }],
  });
  assert.equal(moveWithStage.ok, true);
  assert.equal(
    automationSummary(
      {
        triggerType: "deal_stage_changed",
        triggerStageId: stageId,
        delayMinutes: 0,
        steps: [{ action: "add_note", text: "Stage changed." }],
      },
      {},
      { [stageId]: "Booked" },
    ),
    "Deal stage changed to Booked: Add note: Stage changed.",
  );
});

test("template list uses only supported triggers and actions and follows the plan", () => {
  const supportedTriggers = new Set([
    "new_lead",
    "quote_accepted",
    "invoice_paid",
    "booking_created",
    "deal_won",
    "deal_stage_changed",
  ]);
  const supportedActions = new Set(["send_email", "add_note"]);

  assert.equal(AUTOMATION_TEMPLATES.length, 3);
  assert.deepEqual(
    AUTOMATION_TEMPLATES.map((template) => template.name),
    [
      "Welcome a new lead",
      "Confirm a booking",
      "Thank the customer when a deal is won",
    ],
  );
  for (const template of AUTOMATION_TEMPLATES) {
    assert.ok(supportedTriggers.has(template.triggerType), template.name);
    assert.ok(template.steps.length > 0, template.name);
    for (const step of template.steps) {
      assert.ok(supportedActions.has(step.action), `${template.name} ${step.action}`);
    }
  }

  const welcome = AUTOMATION_TEMPLATES.find((template) => template.id === "welcome-new-lead");
  assert.ok(welcome);
  assert.equal(welcome.triggerType, "new_lead");
  assert.equal(welcome.delayMinutes, 0);
  assert.deepEqual(
    welcome.steps.map((step) => step.action),
    ["send_email", "add_note"],
  );
  assert.match(welcome.steps[1].text, /one day/);

  const booking = AUTOMATION_TEMPLATES.find((template) => template.id === "confirm-booking");
  assert.ok(booking);
  assert.equal(booking.triggerType, "booking_created");
  assert.deepEqual(
    booking.steps.map((step) => step.action),
    ["send_email"],
  );

  const won = AUTOMATION_TEMPLATES.find((template) => template.id === "thank-customer-deal-won");
  assert.ok(won);
  assert.equal(won.triggerType, "deal_won");
  assert.deepEqual(
    won.steps.map((step) => step.action),
    ["send_email", "add_note"],
  );

  assert.equal(allowedAutomationTemplates({ automations: true }).length, 3);
  assert.equal(allowedAutomationTemplates({ automations: false }).length, 0);
  assert.match(triggerPlanGateNote("new_lead", { automations: false }), /not included in your plan/i);
  assert.equal(triggerPlanGateNote("new_lead", { automations: true }), null);
});

test("use this template prefills values, saves after a template email is picked, and checks duplicate names per tenant", async () => {
  const welcome = AUTOMATION_TEMPLATES.find((template) => template.id === "welcome-new-lead");
  assert.ok(welcome);
  const values = templateFormValues(welcome);
  assert.deepEqual(values, {
    name: "Welcome a new lead",
    triggerType: "new_lead",
    delayMinutes: 0,
    timing: "immediate",
    steps: [
      { action: "send_email", templateId: "" },
      { action: "add_note", text: "This lead needs a reply within one day." },
    ],
  });

  const missingTemplate = validateAutomationInput({
    name: values.name,
    triggerType: values.triggerType,
    delayMinutes: values.delayMinutes,
    steps: values.steps,
  });
  assert.equal(missingTemplate.ok, false);
  if (!missingTemplate.ok) {
    assert.equal(missingTemplate.errors["steps.0.templateId"], TEMPLATE_REQUIRED_MESSAGE);
  }

  const template = await templateFor(tenants.a, "welcome template");
  const input = {
    name: values.name,
    triggerType: values.triggerType,
    delayMinutes: values.delayMinutes,
    steps: values.steps.map((step) =>
      step.action === "send_email"
        ? { action: "send_email", templateId: template.id }
        : step,
    ),
  };

  const saved = await createAutomation(clients.a, tenants.a, input);
  assert.equal(saved.ok, true, String(saved.error));
  assert.equal(saved.data.triggerType, "new_lead");
  assert.equal(saved.data.delayMinutes, 0);
  assert.equal(saved.data.steps.length, 2);

  const duplicate = await createAutomation(clients.a, tenants.a, input);
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.error.detail?.duplicate, true);
  assert.match(AUTOMATION_FORM.duplicateName, /Choose a new name/);

  const second = await createAutomation(clients.a, tenants.a, {
    ...input,
    name: "Template second automation",
  });
  assert.equal(second.ok, true, String(second.error));
  const renameDuplicate = await updateAutomation(clients.a, tenants.a, second.data.id, input);
  assert.equal(renameDuplicate.ok, false);
  assert.equal(renameDuplicate.error.detail?.duplicate, true);

  const listedA = await listAutomations(clients.a, tenants.a);
  const listedB = await listAutomations(clients.b, tenants.b);
  assert.equal(automationNameTaken(values.name, listedA.data), true);
  assert.equal(automationNameTaken(values.name, listedB.data), false);

  const templateB = await templateFor(tenants.b, "welcome template b");
  const savedB = await createAutomation(clients.b, tenants.b, {
    ...input,
    steps: [
      { action: "send_email", templateId: templateB.id },
      { action: "add_note", text: "This lead needs a reply within one day." },
    ],
  });
  assert.equal(savedB.ok, true, String(savedB.error));
  assert.equal(savedB.data.tenantId, tenants.b);
  const crossRead = await clients.b
    .from("automations")
    .select("id")
    .eq("id", saved.data.id);
  assert.equal(crossRead.error, null, String(crossRead.error));
  assert.equal(crossRead.data.length, 0, "tenant B cannot read tenant A's template automation");

  await deleteAutomation(clients.a, tenants.a, saved.data.id);
  await deleteAutomation(clients.a, tenants.a, second.data.id);
  await deleteAutomation(clients.b, tenants.b, savedB.data.id);
});

test("table readers and writers keep tenant scope and CRUD works", async () => {
  const input = {
    name: "Table CRUD automation",
    triggerType: "new_lead",
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "A table test note" }],
  };
  const created = await createAutomation(clients.a, tenants.a, input);
  assert.equal(created.ok, true, String(created.error));

  const listed = await listAutomations(clients.a, tenants.a);
  assert.equal(listed.ok, true, String(listed.error));
  assert.ok(listed.data.some((row) => row.id === created.data.id));

  const updated = await updateAutomation(clients.a, tenants.a, created.data.id, {
    ...input,
    name: "Table CRUD automation updated",
  });
  assert.equal(updated.ok, true, String(updated.error));
  assert.equal(updated.data.name, "Table CRUD automation updated");

  const toggled = await setAutomationActive(clients.a, tenants.a, created.data.id, false);
  assert.equal(toggled.ok, true, String(toggled.error));
  assert.equal(toggled.data.active, false);

  const crossRead = await clients.b.from("automations").select("id").eq("id", created.data.id);
  assert.equal(crossRead.error, null, String(crossRead.error));
  assert.equal(crossRead.data.length, 0, "tenant B cannot read tenant A's automation");

  const crossWrite = await clients.b
    .from("automations")
    .update({ name: "Stolen" })
    .eq("id", created.data.id)
    .select("id");
  assert.equal(crossWrite.error, null, String(crossWrite.error));
  assert.equal(crossWrite.data.length, 0, "tenant B cannot change tenant A's automation");

  const crossOtherTenant = await setAutomationActive(clients.b, tenants.b, created.data.id, true);
  assert.equal(crossOtherTenant.ok, false);

  const removed = await deleteAutomation(clients.a, tenants.a, created.data.id);
  assert.equal(removed.ok, true, String(removed.error));
});

test("the runner fires once, skips inactive and other tenants, and logs runs", async () => {
  const template = await templateFor(tenants.a, "main");
  const active = await createAutomation(service, tenants.a, {
    name: "Main runner automation",
    triggerType: "new_lead",
    delayMinutes: 0,
    steps: [
      { action: "send_email", templateId: template.id },
      { action: "add_note", text: "Welcome note from automation." },
    ],
  });
  assert.equal(active.ok, true, String(active.error));

  const inactive = await createAutomation(service, tenants.a, {
    name: "Inactive runner automation",
    triggerType: "new_lead",
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "Should not appear." }],
  });
  assert.equal(inactive.ok, true, String(inactive.error));
  await service.from("automations").update({ active: false }).eq("id", inactive.data.id);

  const otherTemplate = await templateFor(tenants.b, "other");
  const other = await createAutomation(service, tenants.b, {
    name: "Other tenant automation",
    triggerType: "new_lead",
    delayMinutes: 0,
    steps: [{ action: "send_email", templateId: otherTemplate.id }],
  });
  assert.equal(other.ok, true, String(other.error));

  const contact = await createContact(tenants.a, "a");
  const provider = createTestProvider({ ok: true, providerMessageId: "auto-1" });
  const event = {
    tenantId: tenants.a,
    triggerType: "new_lead",
    sourceRecordId: contact.id,
    contactId: contact.id,
  };

  const day = new Date("2026-12-17T10:00:00.000Z");
  const first = await runAutomationsForTrigger(service, event, {
    provider,
    from: "noreply@example.com",
    now: day,
  });
  assert.equal(first.ok, 2, "two steps ran");
  assert.equal(first.failed, 0);
  assert.equal(provider.calls.length, 1, "one email sent");
  assert.equal(provider.calls[0].envelope.to[0], contact.email);

  const runs = await listAutomationRuns(service, tenants.a, active.data.id);
  assert.equal(runs.ok, true, String(runs.error));
  assert.equal(runs.data.length, 2, "one run row per step");
  assert.deepEqual(
    runs.data.map((run) => run.stepIndex).sort((left, right) => left - right),
    [0, 1],
  );
  assert.ok(runs.data.every((run) => run.status === "ok"));
  assert.ok(runs.data.every((run) => run.sourceRecordId === contact.id));
  assert.equal((await listAutomationRuns(service, tenants.a, inactive.data.id)).data.length, 0);
  assert.equal((await listAutomationRuns(service, tenants.b, other.data.id)).data.length, 0);

  const noted = await service.from("contacts").select("notes").eq("id", contact.id).single();
  assert.equal(noted.error, null, String(noted.error));
  assert.equal(noted.data.notes, "Existing note\nWelcome note from automation.");

  const retry = await runAutomationsForTrigger(service, event, {
    provider,
    from: "noreply@example.com",
    now: day,
  });
  assert.equal(retry.created, 0);
  assert.equal(retry.ok, 0);
  assert.equal(provider.calls.length, 1, "a retry does not send the email twice");
  const afterRetry = await listAutomationRuns(service, tenants.a, active.data.id);
  assert.equal(afterRetry.data.length, 2, "a retry does not add run rows");
  const notedAgain = await service.from("contacts").select("notes").eq("id", contact.id).single();
  assert.equal(notedAgain.data.notes, "Existing note\nWelcome note from automation.");
});

test("new triggers run through the same runner and stay within one business and stage", async () => {
  const now = new Date("2026-12-17T10:00:00.000Z");
  const stagesA = await ensureStages(tenants.a, 2);
  const stagesB = await ensureStages(tenants.b, 1);
  const contactA = await createContact(tenants.a, "new-triggers");
  const contactB = await createContact(tenants.b, "new-triggers");

  const choicesA = await listAutomationStageChoices(service, tenants.a);
  const choicesB = await listAutomationStageChoices(service, tenants.b);
  assert.equal(choicesA.ok, true, String(choicesA.error));
  assert.equal(choicesB.ok, true, String(choicesB.error));
  assert.ok(choicesA.data.some((stage) => stage.id === stagesA[0].id));
  assert.equal(
    choicesA.data.some((stage) => stagesB.some((other) => other.id === stage.id)),
    false,
    "business A stage choices never include business B stages",
  );

  const quoteAutoA = await createAutomation(service, tenants.a, {
    name: "Quote accepted A",
    triggerType: "quote_accepted",
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "Quote accepted note A" }],
  });
  const quoteAutoB = await createAutomation(service, tenants.b, {
    name: "Quote accepted B",
    triggerType: "quote_accepted",
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "Quote accepted note B" }],
  });
  const invoiceAutoA = await createAutomation(service, tenants.a, {
    name: "Invoice paid A",
    triggerType: "invoice_paid",
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "Invoice paid note A" }],
  });
  const invoiceAutoB = await createAutomation(service, tenants.b, {
    name: "Invoice paid B",
    triggerType: "invoice_paid",
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "Invoice paid note B" }],
  });
  const stageAutoA = await createAutomation(service, tenants.a, {
    name: "Stage moved A",
    triggerType: "deal_stage_changed",
    triggerStageId: stagesA[1].id,
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "Stage moved note A" }],
  });
  assert.equal(stageAutoA.ok, true, String(stageAutoA.error));
  assert.equal(stageAutoA.data.triggerStageId, stagesA[1].id);
  const stageAutoB = await createAutomation(service, tenants.b, {
    name: "Stage moved B",
    triggerType: "deal_stage_changed",
    triggerStageId: stagesB[0].id,
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "Stage moved note B" }],
  });
  for (const saved of [quoteAutoA, quoteAutoB, invoiceAutoA, invoiceAutoB, stageAutoA, stageAutoB]) {
    assert.equal(saved.ok, true, String(saved.error));
  }

  const differentStage = await runAutomationsForTrigger(
    service,
    {
      tenantId: tenants.a,
      triggerType: "deal_stage_changed",
      sourceRecordId: crypto.randomUUID(),
      contactId: contactA.id,
      stageId: stagesA[0].id,
    },
    { now },
  );
  assert.equal(differentStage.created, 0, "a different stage does not fire the automation");

  for (const triggerType of ["quote_accepted", "invoice_paid"]) {
    const ran = await runAutomationsForTrigger(
      service,
      {
        tenantId: tenants.a,
        triggerType,
        sourceRecordId: crypto.randomUUID(),
        contactId: contactA.id,
      },
      { now },
    );
    assert.equal(ran.created, 1, triggerType);
    assert.equal(ran.ok, 1, triggerType);
  }
  const stageRan = await runAutomationsForTrigger(
    service,
    {
      tenantId: tenants.a,
      triggerType: "deal_stage_changed",
      sourceRecordId: crypto.randomUUID(),
      contactId: contactA.id,
      stageId: stagesA[1].id,
    },
    { now },
  );
  assert.equal(stageRan.created, 1);
  assert.equal(stageRan.ok, 1);

  assert.equal((await listAutomationRuns(service, tenants.a, quoteAutoA.data.id)).data.length, 1);
  assert.equal((await listAutomationRuns(service, tenants.a, invoiceAutoA.data.id)).data.length, 1);
  assert.equal((await listAutomationRuns(service, tenants.a, stageAutoA.data.id)).data.length, 1);
  assert.equal((await listAutomationRuns(service, tenants.b, quoteAutoB.data.id)).data.length, 0);
  assert.equal((await listAutomationRuns(service, tenants.b, invoiceAutoB.data.id)).data.length, 0);
  assert.equal((await listAutomationRuns(service, tenants.b, stageAutoB.data.id)).data.length, 0);

  const crossTenantStage = await runAutomationsForTrigger(
    service,
    {
      tenantId: tenants.a,
      triggerType: "deal_stage_changed",
      sourceRecordId: crypto.randomUUID(),
      contactId: contactA.id,
      stageId: stagesB[0].id,
    },
    { now },
  );
  assert.equal(crossTenantStage.created, 0, "business A never fires a stage for business B");
  const bStageRan = await runAutomationsForTrigger(
    service,
    {
      tenantId: tenants.b,
      triggerType: "deal_stage_changed",
      sourceRecordId: crypto.randomUUID(),
      contactId: contactB.id,
      stageId: stagesB[0].id,
    },
    { now },
  );
  assert.equal(bStageRan.created, 1);
  assert.equal((await listAutomationRuns(service, tenants.b, stageAutoB.data.id)).data.length, 1);
  assert.equal((await listAutomationRuns(service, tenants.a, stageAutoA.data.id)).data.length, 1);

  const notedA = await service.from("contacts").select("notes").eq("id", contactA.id).single();
  assert.match(notedA.data.notes, /Quote accepted note A/);
  assert.match(notedA.data.notes, /Invoice paid note A/);
  assert.match(notedA.data.notes, /Stage moved note A/);
  const notedB = await service.from("contacts").select("notes").eq("id", contactB.id).single();
  assert.match(notedB.data.notes, /Stage moved note B/);
  assert.doesNotMatch(notedB.data.notes, /note A/);
}, 90_000);

test("the runner respects the plan feature and plan email limit", async () => {
  const quiet = await service
    .from("automations")
    .update({ active: false })
    .eq("tenant_id", tenants.a)
    .eq("active", true);
  assert.equal(quiet.error, null, String(quiet.error));

  const contact = await createContact(tenants.starter, "starter");
  const template = await templateFor(tenants.a, "limit");
  const starterAutomation = await createAutomation(service, tenants.starter, {
    name: "Starter should not run",
    triggerType: "new_lead",
    delayMinutes: 0,
    steps: [
      { action: "send_email", templateId: template.id },
      { action: "add_note", text: "Starter note" },
    ],
  });
  assert.equal(starterAutomation.ok, true, String(starterAutomation.error));

  const provider = createTestProvider({ ok: true, providerMessageId: "limit-1" });
  const starterSummary = await runAutomationsForTrigger(
    service,
    {
      tenantId: tenants.starter,
      triggerType: "new_lead",
      sourceRecordId: contact.id,
      contactId: contact.id,
    },
    { provider, from: "noreply@example.com", now: new Date("2026-12-17T10:00:00.000Z") },
  );
  assert.equal(starterSummary.created, 0);
  assert.equal(provider.calls.length, 0);
  assert.equal((await listAutomationRuns(service, tenants.starter, starterAutomation.data.id)).data.length, 0);

  const updatedLimit = await service
    .from("system_settings")
    .upsert({ key: "email_month_limit_crm_system", value: "0" }, { onConflict: "key" });
  assert.equal(updatedLimit.error, null, String(updatedLimit.error));

  try {
    const growthTemplate = await templateFor(tenants.a, "email limit");
    const growthAutomation = await createAutomation(service, tenants.a, {
      name: "Email limit automation",
      triggerType: "new_lead",
      delayMinutes: 0,
      steps: [{ action: "send_email", templateId: growthTemplate.id }],
    });
    assert.equal(growthAutomation.ok, true, String(growthAutomation.error));

    const growthContact = await createContact(tenants.a, "limit");
    const summary = await runAutomationsForTrigger(
      service,
      {
        tenantId: tenants.a,
        triggerType: "new_lead",
        sourceRecordId: growthContact.id,
        contactId: growthContact.id,
      },
      { provider, from: "noreply@example.com", now: new Date("2026-12-17T10:00:00.000Z") },
    );
    assert.equal(summary.ok, 0);
    assert.equal(summary.skipped, 1);
    assert.equal(provider.calls.length, 0);
    const runs = await listAutomationRuns(service, tenants.a, growthAutomation.data.id);
    assert.equal(runs.data[0].status, "skipped");
    assert.ok(runs.data[0].error && runs.data[0].error.length > 0);
  } finally {
    await restoreEmailLimit();
  }
});

test("a refused provider send holds the mail for review and logs the failed run", async () => {
  const quiet = await service
    .from("automations")
    .update({ active: false })
    .eq("tenant_id", tenants.a)
    .eq("active", true);
  assert.equal(quiet.error, null, String(quiet.error));

  const template = await templateFor(tenants.a, "held");
  const automation = await createAutomation(service, tenants.a, {
    name: "Held mail automation",
    triggerType: "new_lead",
    delayMinutes: 0,
    steps: [{ action: "send_email", templateId: template.id }],
  });
  assert.equal(automation.ok, true, String(automation.error));

  const contact = await createContact(tenants.a, "held");
  const provider = createTestProvider({ ok: false, reason: "rejected", status: 422 });
  const summary = await runAutomationsForTrigger(
    service,
    {
      tenantId: tenants.a,
      triggerType: "new_lead",
      sourceRecordId: contact.id,
      contactId: contact.id,
    },
    { provider, from: "noreply@example.com", now: new Date("2026-12-17T10:00:00.000Z") },
  );
  assert.equal(summary.failed, 1);
  assert.equal(provider.calls.length, 1);

  const runs = await listAutomationRuns(service, tenants.a, automation.data.id);
  assert.equal(runs.data[0].status, "failed");
  assert.ok(runs.data[0].error && runs.data[0].error.length > 0);

  const held = await service
    .from("mail_messages")
    .select("state, held_reason, address, subject")
    .eq("tenant_id", tenants.a)
    .eq("address", contact.email)
    .single();
  assert.equal(held.error, null, String(held.error));
  assert.equal(held.data.state, "held");
  assert.equal(held.data.held_reason, "provider_refused");
  assert.ok(held.data.subject.includes("Hello"));
});

test("quiet hours hold a run, show Held with 08:00, then show it late when it sends", async () => {
  const contact = await createContact(tenants.quiet, "quiet");
  const automation = await createAutomation(service, tenants.quiet, {
    name: "Quiet hours automation",
    triggerType: "new_lead",
    delayMinutes: 0,
    steps: [{ action: "add_note", text: "Quiet hours note" }],
  });
  assert.equal(automation.ok, true, String(automation.error));

  const triggerAt = new Date("2026-12-17T14:00:00.000Z");
  const summary = await runAutomationsForTrigger(
    service,
    {
      tenantId: tenants.quiet,
      triggerType: "new_lead",
      sourceRecordId: contact.id,
      contactId: contact.id,
    },
    { now: triggerAt },
  );
  assert.equal(summary.created, 1);
  assert.equal(summary.ok, 0);

  let runs = await listAutomationRuns(service, tenants.quiet, automation.data.id);
  assert.equal(runs.ok, true, String(runs.error));
  assert.equal(runs.data.length, 1);
  assert.equal(runs.data[0].status, "pending");
  assert.equal(new Date(runs.data[0].heldUntil).toISOString(), "2026-12-18T00:00:00.000Z");
  assert.equal(new Date(runs.data[0].originalDueAt).toISOString(), "2026-12-17T14:00:00.000Z");

  const before = await service
    .from("contacts")
    .select("notes")
    .eq("id", contact.id)
    .single();
  assert.equal(before.data.notes, "Existing note", "a held step adds no note yet");

  const crossRead = await clients.b
    .from("automation_runs")
    .select("id")
    .eq("id", runs.data[0].id);
  assert.equal(crossRead.error, null, String(crossRead.error));
  assert.equal(crossRead.data.length, 0, "tenant B cannot read tenant A's run log row");

  const heldRows = await listAutomationRunLogRows(service, tenants.quiet, 50);
  assert.equal(heldRows.ok, true, String(heldRows.error));
  const heldLog = buildAutomationRunLog({
    rows: heldRows.data,
    automationNames: { [automation.data.id]: "Quiet hours automation" },
    templateNames: {},
    timeZone: "Asia/Manila",
    limit: 50,
  });
  assert.equal(heldLog.entries.length, 1);
  assert.equal(heldLog.entries[0].result, "Held");
  assert.match(heldLog.entries[0].heldNote ?? "", /Held until 08:00/);
  assert.match(heldLog.entries[0].heldNote ?? "", /quiet hours/i);

  const processed = await processDueAutomationRuns(service, {
    now: new Date("2026-12-18T00:00:00.000Z"),
  });
  assert.equal(processed.ran, true);
  assert.ok(processed.ok >= 1);

  runs = await listAutomationRuns(service, tenants.quiet, automation.data.id);
  assert.equal(runs.ok, true, String(runs.error));
  assert.equal(runs.data[0].status, "ok");
  assert.equal(new Date(runs.data[0].finishedAt).toISOString(), "2026-12-18T00:00:00.000Z");
  assert.equal(new Date(runs.data[0].heldUntil).toISOString(), "2026-12-18T00:00:00.000Z");

  const after = await service
    .from("contacts")
    .select("notes")
    .eq("id", contact.id)
    .single();
  assert.equal(after.data.notes, "Existing note\nQuiet hours note");

  const afterRows = await listAutomationRunLogRows(service, tenants.quiet, 50);
  assert.equal(afterRows.ok, true, String(afterRows.error));
  const lateLog = buildAutomationRunLog({
    rows: afterRows.data,
    automationNames: { [automation.data.id]: "Quiet hours automation" },
    templateNames: {},
    timeZone: "Asia/Manila",
    limit: 50,
  });
  assert.equal(lateLog.entries[0].result, "Successful");
  assert.equal(
    lateLog.entries[0].heldNote,
    "Went out late by 10 hours because quiet hours run from 21:00 to 08:00.",
  );
  assert.equal(lateLog.entries[0].steps[0].text, "Added the note");

  const otherRows = await listAutomationRunLogRows(service, tenants.b, 50);
  assert.equal(otherRows.ok, true, String(otherRows.error));
  assert.equal(otherRows.data.some((row) => row.tenantId === tenants.quiet), false);
});
