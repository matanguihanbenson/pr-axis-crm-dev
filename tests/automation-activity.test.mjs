import { beforeEach, mock, test } from "bun:test";
import assert from "node:assert/strict";

/**
 * An automation writes one activity row for each real change, with the actor
 * Automatic and the rule named. A run that did nothing, or a send that was
 * refused, writes none. A failed insert never fails the automation.
 */

let rows = [];
let healthRows = [];
let inserts = [];
let failActivity = false;
let noContact = false;
let sendResult = { ok: true, providerMessageId: "pm-1" };
let seq = 0;

const CONTACT = { id: "contact-1", name: "Ana Reyes", email: "ana@example.com", phone: null };
const TENANT = {
  id: "tenant-1",
  business_name: "Cebu Plumbing",
  status: "active",
  timezone: "Asia/Manila",
  workflows_paused: false,
  workflow_switches: {},
  deleted_at: null,
};

function adminClient() {
  return {
    from(table) {
      if (table === "activity_log") {
        return {
          insert(row) {
            inserts.push(row);
            return {
              select() {
                return {
                  maybeSingle: async () =>
                    failActivity
                      ? { data: null, error: { message: "activity table is down" } }
                      : { data: { id: `act-${++seq}` }, error: null },
                };
              },
            };
          },
        };
      }
      if (table === "health_events") {
        return {
          insert: async (row) => {
            healthRows.push(row);
            return { error: null };
          },
        };
      }
      if (table === "contacts") {
        return {
          select() {
            return {
              eq() {
                return {
                  eq() {
                    return {
                      is() {
                        return { maybeSingle: async () => ({ data: noContact ? null : CONTACT, error: null }) };
                      },
                    };
                  },
                };
              },
            };
          },
        };
      }
      return { insert: async () => ({ error: null }) };
    },
  };
}

const AUTOMATION = {
  id: "automation-1",
  tenantId: "tenant-1",
  name: "Follow-up",
  active: true,
  triggerType: "deal_won",
  triggerStageId: null,
  delayMinutes: 0,
  visitHoursBefore: 24,
  steps: [{ action: "add_note", text: "Start the work." }],
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

let automation = { ...AUTOMATION };
let dueRuns = [];
const runsById = new Map();

mock.module("server-only", () => ({}));
mock.module("@/lib/supabase/admin", () => ({ getAdminSupabase: () => adminClient() }));
mock.module("@/lib/webhooks-queue", () => ({ emitWebhookEvent: async () => {} }));
mock.module("@/lib/errors/log", () => ({
  logHealthEvent: async (_admin, error) => {
    healthRows.push({ code: error.code });
  },
  failAction: async (error) => error.message,
}));
mock.module("@/lib/workflows", () => ({
  workflowIdForAutomationTrigger: () => "workflow-1",
  workflowRunAllowed: () => true,
}));
mock.module("@/lib/db/tenants", () => ({ getTenantById: async () => ({ ok: true, data: TENANT }) }));
mock.module("@/lib/db/limits", () => ({
  planFeatureRefusal: async () => null,
  planLimitRefusal: async () => null,
}));
mock.module("@/lib/db/messages", () => ({
  createOutboundMessage: async () => ({ ok: true, data: { id: "message-1" } }),
  markMessageResult: async () => ({ ok: true, data: true }),
}));
mock.module("@/lib/db/email-templates", () => ({
  getEmailTemplate: async () => ({ ok: true, data: { id: "template-1" } }),
}));
mock.module("@/lib/db/leads", () => ({
  appendLeadNote: async () => ({ ok: true, data: true }),
}));
mock.module("@/lib/mail/email-template-render", () => ({
  renderEmailTemplate: () => ({ subject: "Hello", text: "Hello Ana", html: "<p>Hello Ana</p>" }),
}));
mock.module("@/lib/mail/providers", () => ({ resolveMailProvider: async () => ({ ok: true, provider: {} }) }));
mock.module("@/lib/mail/test-message", () => ({ platformFromAddress: () => "hello@pr-axis.dev" }));
mock.module("@/lib/mail/send", () => ({ sendMail: async () => sendResult }));
mock.module("@/lib/db/automations", () => ({
  claimAutomationRun: async (_admin, _tenantId, runId) => ({
    ok: true,
    data: runsById.get(runId) ?? null,
  }),
  createAutomationRun: async (_admin, input) => {
    const run = { id: `run-${++seq}`, status: "pending", ...input };
    runsById.set(run.id, run);
    return { ok: true, data: run };
  },
  finishAutomationRun: async () => ({ ok: true, data: true }),
  holdAutomationRun: async () => ({ ok: true, data: true }),
  listActiveAutomationsForTrigger: async () => ({ ok: true, data: [automation] }),
  listAutomations: async () => ({ ok: true, data: [automation] }),
  listDueAutomationRuns: async () => ({ ok: true, data: dueRuns }),
  listPendingAutomationRunsForRecord: async () => ({ ok: true, data: [] }),
  reschedulePendingAutomationRun: async () => ({ ok: true, data: true }),
  skipPendingAutomationRun: async () => ({ ok: true, data: true }),
}));

const { activitySentence } = await import("@/lib/activity");
const { runAutomationsForTrigger, processDueAutomationRuns } = await import("@/lib/automations-runner");

const admin = adminClient();
const NOW = new Date("2026-12-25T02:00:00.000Z");

function triggerRun(step) {
  automation = { ...AUTOMATION, steps: [step] };
  return runAutomationsForTrigger(
    admin,
    { tenantId: TENANT.id, triggerType: "deal_won", sourceRecordId: "deal-1", contactId: CONTACT.id },
    { now: NOW },
  );
}

function queuedRun(step) {
  const run = {
    id: `due-${++seq}`,
    tenantId: TENANT.id,
    automationId: automation.id,
    triggerType: "deal_won",
    sourceRecordId: "deal-1",
    contactId: CONTACT.id,
    stepIndex: 0,
    action: step,
    status: "pending",
    dueAt: NOW.toISOString(),
    originalDueAt: NOW.toISOString(),
    heldUntil: null,
    finishedAt: null,
    error: null,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
  };
  dueRuns = [...dueRuns, run];
  runsById.set(run.id, run);
  return run;
}

beforeEach(() => {
  rows = [];
  healthRows = [];
  inserts = [];
  failActivity = false;
  noContact = false;
  dueRuns = [];
  automation = { ...AUTOMATION };
  runsById.clear();
  sendResult = { ok: true, providerMessageId: "pm-1" };
});

test("an automation that sends an email writes one row, actor Automatic, linked to the contact", async () => {
  const summary = await triggerRun({ action: "send_email", templateId: "0f0b1c1e-0000-4000-8000-000000000001" });

  assert.equal(summary.ok, 1, JSON.stringify(summary));
  assert.equal(inserts.length, 1, "exactly one activity insert");
  const row = inserts[0];
  assert.equal(row.tenant_id, TENANT.id);
  assert.equal(row.actor_name, "Automatic");
  assert.equal(row.actor_user_id, null);
  assert.equal(row.action, "email.sent");
  assert.equal(row.target_type, "contact");
  assert.equal(row.target_id, CONTACT.id);
  assert.equal(row.target_label, "Ana Reyes");
  assert.equal(row.source, "Follow-up");

  const sentence = activitySentence({
    action: row.action,
    actor: row.actor_name,
    targetType: row.target_type,
    targetLabel: row.target_label,
    source: row.source,
  });
  assert.equal(sentence, "Automatic sent an email to Ana Reyes by the Follow-up automation.");
});

test("an automation that adds a note writes one contact row with the rule in the sentence", async () => {
  const summary = await triggerRun({ action: "add_note", text: "Start the work." });

  assert.equal(summary.ok, 1, JSON.stringify(summary));
  assert.equal(inserts.length, 1);
  assert.equal(inserts[0].action, "contact.updated");
  assert.equal(inserts[0].target_id, CONTACT.id);
  assert.equal(inserts[0].source, "Follow-up");
  assert.equal(
    activitySentence({
      action: inserts[0].action,
      actor: inserts[0].actor_name,
      targetType: inserts[0].target_type,
      targetLabel: inserts[0].target_label,
      source: inserts[0].source,
    }),
    "Automatic updated contact Ana Reyes by the Follow-up automation.",
  );
});

test("a run that found nothing to do writes no row", async () => {
  noContact = true;
  const summary = await triggerRun({ action: "add_note", text: "Start the work." });

  assert.equal(summary.skipped, 1);
  assert.equal(summary.ok, 0);
  assert.equal(inserts.length, 0);

  noContact = false;
  const empty = await processDueAutomationRuns(admin, { now: NOW });
  assert.equal(empty.ran, true);
  assert.equal(empty.created + empty.ok + empty.skipped + empty.failed, 0);
  assert.equal(inserts.length, 0, "a due pass with no runs writes nothing");
});

test("a send the gate refused writes no row", async () => {
  sendResult = { ok: false, reason: "cap", message: "This business has reached its sending limit." };

  const summary = await triggerRun({ action: "send_email", templateId: "0f0b1c1e-0000-4000-8000-000000000001" });

  assert.equal(summary.skipped, 1);
  assert.equal(summary.ok, 0);
  assert.equal(inserts.length, 0);
});

test("a send the provider failed writes no row", async () => {
  sendResult = { ok: false, reason: "provider", message: "The provider refused the message." };

  const summary = await triggerRun({ action: "send_email", templateId: "0f0b1c1e-0000-4000-8000-000000000001" });

  assert.equal(summary.failed, 1);
  assert.equal(inserts.length, 0);
});

test("a delayed run writes one row with the same rule name from one automation read", async () => {
  const step = { action: "send_email", templateId: "0f0b1c1e-0000-4000-8000-000000000001" };
  queuedRun(step);

  const summary = await processDueAutomationRuns(admin, { now: NOW });

  assert.equal(summary.ok, 1, JSON.stringify(summary));
  assert.equal(inserts.length, 1);
  assert.equal(inserts[0].source, "Follow-up");
  assert.equal(inserts[0].target_id, CONTACT.id);
});

test("a failed activity insert never stops the automation", async () => {
  failActivity = true;

  const summary = await triggerRun({ action: "add_note", text: "Start the work." });

  assert.equal(summary.ok, 1, "the step still ran and finished ok");
  assert.equal(inserts.length, 1, "the insert was tried once");
  assert.equal(healthRows.length, 1, "the failure is recorded as a health event");
  assert.equal(healthRows[0].code, "CRM_DATA_FAILED");
});
