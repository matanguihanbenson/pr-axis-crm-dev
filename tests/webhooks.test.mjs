import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import {
  WEBHOOK,
  WEBHOOK_EVENTS,
  WEBHOOK_EVENT_LABELS,
  WEBHOOK_SIGNATURE_HEADER,
  webhookFailureWords,
  webhookUrlProblem,
} from "../lib/webhooks.ts";

const migration = readFileSync("supabase/migrations/20261223140000_tenant_webhooks.sql", "utf8");
const recordIds = readFileSync(
  "supabase/migrations/20261223150000_activity_record_ids.sql",
  "utf8",
);
const occurrenceKey = readFileSync(
  "supabase/migrations/20261223220000_webhook_event_occurrence.sql",
  "utf8",
);

test("only a public https address is accepted", () => {
  assert.equal(webhookUrlProblem("https://hooks.zapier.com/x"), null);
  assert.equal(webhookUrlProblem("https://example.com/hook"), null);
  for (const bad of [
    "http://example.com/hook",
    "https://localhost/hook",
    "https://127.0.0.1/hook",
    "https://10.0.0.5/hook",
    "https://172.16.4.4/hook",
    "https://172.31.9.9/hook",
    "https://192.168.1.10/hook",
    "https://169.254.1.1/hook",
    "https://[::1]/hook",
    "https://0.0.0.0/hook",
    "https://box.internal/hook",
    "https://user:pass@example.com/hook",
    "not a url",
  ]) {
    assert.equal(webhookUrlProblem(bad), WEBHOOK.badUrl, bad);
  }
  // 172.32 is outside the private block.
  assert.equal(webhookUrlProblem("https://172.32.0.1/hook"), null);
});

test("the events are the ones the app records today", () => {
  const activity = readFileSync("lib/activity.ts", "utf8");
  for (const event of WEBHOOK_EVENTS) {
    assert.ok(activity.includes(`"${event}"`), `${event} is an activity action`);
    assert.ok(WEBHOOK_EVENT_LABELS[event].length > 0);
  }
  for (const event of ["lead.created", "form.submitted", "quote.sent", "task.completed"]) {
    assert.ok(WEBHOOK_EVENTS.includes(event), `${event} is offered`);
  }
  assert.equal(WEBHOOK_EVENTS.length, 13);
  assert.equal(WEBHOOK_SIGNATURE_HEADER, "X-PrAxis-Signature");
});

test("the signature is an HMAC-SHA256 of the body in hex", () => {
  const delivery = readFileSync("lib/webhooks-delivery.ts", "utf8");
  assert.match(delivery, /createHmac\("sha256", secret\)\.update\(body, "utf8"\)\.digest\("hex"\)/);
  assert.match(delivery, /AbortSignal\.timeout\(WEBHOOK_TIMEOUT_MS\)/);
  assert.equal(webhookFailureWords(null), WEBHOOK.noFailure);
  assert.equal(webhookFailureWords("The receiver answered 500."), "The receiver answered 500.");
});

test("the queue guards one copy per event and caps the hour", () => {
  assert.ok(migration.includes("unique (endpoint_id, event_key)"));
  assert.ok(migration.includes("on conflict (endpoint_id, event_key) do nothing"));
  assert.ok(migration.includes("v_recent >= 200"));
  assert.ok(occurrenceKey.includes("coalesce(p_record, '-')"));
  assert.ok(migration.includes("url ~ '^https://"));
  assert.ok(migration.includes("for update of d skip locked"));
  assert.ok(migration.includes("d.attempts < 5"));
  assert.ok(migration.includes("set status = 'sending', next_attempt_at = now() + interval '5 minutes'"));
  assert.ok(migration.includes("and e.is_active"));
});

test("the secret is encrypted at rest and never read by the page", () => {
  const writer = readFileSync("lib/db/webhooks.ts", "utf8");
  assert.match(writer, /secret: sealWebhookSecret\(input\.secret\)/);
  assert.match(
    writer,
    /const ENDPOINT_SELECT = "id, name, url, events, is_active, last_sent_at, last_failure_reason"/,
    "the list select leaves the secret out",
  );
  const card = readFileSync("components/client/settings/WebhooksCard.tsx", "utf8");
  assert.equal(card.includes("secret="), false);
  const page = readFileSync("app/(client)/settings/integrations/page.tsx", "utf8");
  assert.match(page, /WebhooksCard endpoints=\{webhookRows\}/);
});

test("a final failure writes one activity row and the endpoint says why", () => {
  const delivery = readFileSync("lib/webhooks-delivery.ts", "utf8");
  assert.match(delivery, /action: "webhook\.failed"/);
  assert.match(delivery, /delivery\.attempts \+ 1 >= WEBHOOK_MAX_ATTEMPTS/);
  assert.ok(migration.includes("set last_failure_reason = left(coalesce("));
  assert.ok(migration.includes("set last_sent_at = now(), last_failure_reason = null"));
  const activity = readFileSync("lib/activity.ts", "utf8");
  assert.ok(activity.includes("Webhook ${label} could not be sent."));
});

test("the key carries the activity row, so a repeat event is not a duplicate", () => {
  // One row per occurrence: two part payments on one invoice are two events.
  assert.ok(
    occurrenceKey.includes("p_occurrence::text, gen_random_uuid()::text"),
    "the occurrence completes the key, and a missing one keeps the event",
  );
  assert.ok(occurrenceKey.includes("drop function if exists public.enqueue_tenant_webhook_event(uuid, text, text, jsonb)"));
  assert.ok(migration.includes("unique (endpoint_id, event_key)"), "true duplicates still stop");

  const reader = readFileSync("lib/db/activity.ts", "utf8");
  assert.match(reader, /\.select\("id"\)\s*\.maybeSingle<\{ id: string \}>/);
  assert.match(reader, /occurrenceId: row\?\.id \?\? null/);
  const queue = readFileSync("lib/webhooks-queue.ts", "utf8");
  assert.match(queue, /p_occurrence: input\.occurrenceId \?\? null/);
});

test("the activity row carries the record id and the webhook sends it", () => {
  assert.ok(recordIds.includes("add column if not exists target_id uuid"));
  const activity = readFileSync("lib/db/activity.ts", "utf8");
  assert.match(activity, /target_id: input\.targetId \?\? null/);
  assert.match(activity, /recordId: input\.targetId \?\? null/);
  assert.match(activity, /target_label: input\.targetLabel\.slice\(0, 240\)/);
  assert.match(activity, /source: input\.source\?\.trim\(\)\.slice\(0, 120\) \|\| null/);
});

test("each new event records one row with its own id", () => {
  const task = readFileSync("app/(client)/tasks/actions.ts", "utf8");
  assert.match(task, /action: "task\.completed"/);
  assert.match(task, /targetId: result\.data\.id/);
  assert.equal(task.split('action: "task.completed"').length - 1, 1);

  const form = readFileSync("lib/db/website-form.ts", "utf8");
  assert.equal(form.split('action: "form.submitted"').length - 1, 2);
  assert.equal(form.includes('action: "contact.updated"'), false, "the form writes one row");
  assert.equal(form.includes('action: "lead.created"'), false, "the form never doubles the lead row");
  assert.match(form, /targetId: result\.data\.contact\.id/);

  const leads = readFileSync("app/(client)/leads/actions.ts", "utf8");
  assert.match(leads, /action: "lead\.created"/);
  assert.match(leads, /targetId: result\.data\.contact\.id/);
  const found = readFileSync("app/(client)/leads/found-actions.ts", "utf8");
  assert.match(found, /action: "lead\.created"/);
  assert.match(found, /targetId: row\.contact_id/);

  const quotes = readFileSync("app/(client)/quotes/actions.ts", "utf8");
  assert.match(quotes, /action: "quote\.sent"/);
  assert.match(quotes, /targetId: quoteId/);

  const activity = readFileSync("lib/activity.ts", "utf8");
  for (const sentence of [
    "added lead",
    "sent the website form for",
    "completed task",
    "sent quote",
  ]) {
    assert.ok(activity.includes(sentence), sentence);
  }
});

test("the older call sites name their record too", () => {
  const cases = [
    ["app/(client)/companies/actions.ts", 'action: "company.updated",[\\s\\S]{0,160}?targetId: id,', 1],
    ["app/(client)/contacts/actions.ts", 'action: "contact\\.updated",[\\s\\S]{0,160}?targetId: contactId,', 1],
    ["app/(client)/invoices/actions.ts", 'targetId: invoiceId,', 4],
    ["app/(client)/invoices/actions.ts", 'action: "invoice\\.created",[\\s\\S]{0,160}?targetId: result\\.data\\.id,', 1],
    ["app/(client)/invoices/edit-actions.ts", 'targetId: draft\\.data\\.id,', 1],
    ["app/(client)/pipeline/actions.ts", 'targetId: result\\.data\\.id,', 2],
    ["app/(client)/pipeline/actions.ts", 'action: "company\\.updated",[\\s\\S]{0,160}?targetId: companyId,', 1],
    ["app/(client)/quotes/actions.ts", 'action: "quote\\.created",[\\s\\S]{0,400}?targetId: result\\.data\\.id,', 2],
    ["app/(client)/quotes/actions.ts", 'action: "quote\\.updated",[\\s\\S]{0,160}?targetId: current\\.data\\.id,', 1],
    ["app/(client)/bulk/actions.ts", 'targetId: id,', 2],
    ["app/q/[token]/actions.ts", 'targetId: quote\\.data\\.id,', 1],
  ];
  for (const [file, pattern, count] of cases) {
    const text = readFileSync(file, "utf8");
    assert.equal(
      text.split(new RegExp(pattern)).length - 1 >= count,
      true,
      `${file} carries ${pattern}`,
    );
  }
  // Plan and module rows have no single business record, so they stay null.
  const plan = readFileSync("lib/db/plan-change.ts", "utf8");
  assert.equal(plan.includes("targetId"), false);
});

test("the contact Timeline builds With this person from its own record rows", () => {
  assert.equal(existsSync("lib/contact-story.ts"), false, "the old story reader is gone");
  const timeline = readFileSync("lib/db/contact-timeline.ts", "utf8");
  assert.ok(timeline.includes("buildContactWithPerson({"));
  assert.ok(timeline.includes('.from("quotes")'));
  assert.ok(timeline.includes('.from("customer_invoices")'));
  assert.ok(timeline.includes('.from("task_history")'));
  assert.ok(timeline.includes('.from("messages")'));
  assert.equal(timeline.includes("activity_log"), false, "the Timeline does not repeat activity rows");
  assert.equal(timeline.includes('"lead.created"'), false);
  assert.equal(timeline.includes('"form.submitted"'), false);
  assert.equal(timeline.includes('"task.completed"'), false);
  assert.equal(timeline.includes('"quote.sent"'), false);
});

test("the sender is the activity row, so no call site forgets it", () => {
  const activity = readFileSync("lib/db/activity.ts", "utf8");
  assert.match(activity, /await emitWebhookEvent\(admin, \{/);
  assert.match(activity, /event: input\.action/);
  const queue = readFileSync("lib/webhooks-queue.ts", "utf8");
  assert.match(queue, /enqueue_tenant_webhook_event/);
  assert.match(queue, /business_id: input\.tenantId/);
  const cron = readFileSync("app/api/cron/webhooks/route.ts", "utf8");
  assert.match(cron, /deliverDueWebhooks\(admin, 20\)/);
  // Vercel Hobby allows one run a day, so cron-job.org calls this route.
  assert.match(cron, /export async function GET\(request: Request\)/);
  assert.match(cron, /export async function POST\(request: Request\)/);
  assert.match(cron, /Bearer \$\{cronSecret\}|`Bearer \$\{cronSecret\}`/);
  assert.equal(readFileSync("vercel.json", "utf8").includes("/api/cron/webhooks"), false);
});
