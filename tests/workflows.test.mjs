import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

const {
  RECENT_WORKFLOW_RUN_LIMIT,
  WORKFLOWS,
  WORKFLOW_COPY,
  buildRecentWorkflowRuns,
  buildWorkflowCards,
  formatWorkflowRunOutcome,
  isMailNotSetUpReason,
  workflowDisplayName,
} = await import("@/lib/workflows");
const { WorkflowCard } = await import("@/components/client/workflows/WorkflowCard");
const { WorkflowRecentRuns } = await import("@/components/client/workflows/WorkflowRecentRuns");
const { MODULES } = await import("@/lib/modules");

const registryWorkflows = MODULES.filter(
  (module) => module.category === "automation" && module.workflows.length > 0,
);

function run(overrides = {}) {
  return {
    id: `run-${Math.random()}`,
    workflow: "pr-axis-missed-call",
    event: "missed-call",
    status: "ok",
    detail: {},
    created_at: "2026-12-22T10:00:00.000Z",
    ...overrides,
  };
}

test("one card for each workflow the app has, with the registry names and plain sentences", () => {
  assert.equal(WORKFLOWS.length, registryWorkflows.length);
  assert.deepEqual(
    WORKFLOWS.map((workflow) => workflow.name),
    registryWorkflows.map((module) => module.name),
  );
  assert.deepEqual(
    WORKFLOWS.map((workflow) => workflow.name),
    [
      "Missed-call text-back",
      "Instant reply",
      "Follow-up",
      "Booking and reminders",
      "No-show follow-up",
      "Stale-lead alert",
      "Review request",
    ],
  );
  for (const workflow of WORKFLOWS) {
    assert.ok(workflow.does.length > 10, "every card has one plain sentence");
    assert.ok(workflow.trigger.length > 5, "every card has a plain trigger");
    assert.ok(workflow.workflow.startsWith("pr-axis-") || workflow.workflow.startsWith("sub-"));
  }

  const cards = buildWorkflowCards([], false);
  assert.equal(cards.length, WORKFLOWS.length);
  assert.equal(cards.every((card) => card.on === true && card.lastRun === null), true);
  assert.equal(buildWorkflowCards([], true).every((card) => card.on === false), true);
});

test("run outcomes use plain words, counts and the mail setup stop", () => {
  assert.deepEqual(formatWorkflowRunOutcome(run({ detail: { sent: 4 } })), {
    label: "Sent 4",
    count: 4,
    tone: "ok",
  });
  assert.equal(formatWorkflowRunOutcome(run()).label, "Sent 1");
  assert.equal(formatWorkflowRunOutcome(run({ status: "skipped" })).label, "Nothing to send");
  assert.equal(
    formatWorkflowRunOutcome(
      run({
        status: "skipped",
        detail: { error: "The business has no mail sending set up." },
      }),
    ).label,
    "Stopped: mail is not set up",
  );
  assert.equal(
    formatWorkflowRunOutcome(
      run({ status: "failed", detail: { error: "CRM_MAIL_NOT_CONFIGURED: missing sender" } }),
    ).label,
    "Stopped: mail is not set up",
  );
  const failed = formatWorkflowRunOutcome(
    run({ status: "failed", detail: { error: "CRM_WORKFLOW_FAILED: The webhook did not answer." } }),
  );
  assert.equal(failed.label, "Failed: The webhook did not answer.");
  assert.equal(failed.tone, "danger");
  assert.equal(formatWorkflowRunOutcome(run({ status: "open" })).label, "Still running");
  assert.equal(isMailNotSetUpReason("The business has no mail sending set up."), true);
  assert.equal(isMailNotSetUpReason("The webhook did not answer."), false);
});

test("the recent runs list keeps the last ten newest first with workflow names", () => {
  const rows = [];
  for (let index = 0; index < 12; index += 1) {
    rows.push(
      run({
        id: `run-${index}`,
        workflow: index % 2 === 0 ? "pr-axis-missed-call" : "pr-axis-appointment-confirm",
        created_at: `2026-12-22T10:${String(index).padStart(2, "0")}:00.000Z`,
        status: index === 11 ? "skipped" : "ok",
        detail: index === 11 ? {} : { sent: index + 1 },
      }),
    );
  }
  const recent = buildRecentWorkflowRuns(rows);
  assert.equal(RECENT_WORKFLOW_RUN_LIMIT, 10);
  assert.equal(recent.length, 10);
  assert.equal(recent[0].id, "run-11");
  assert.equal(recent[0].outcome.label, "Nothing to send");
  assert.equal(recent[1].id, "run-10");
  assert.equal(recent[1].outcome.label, "Sent 11");
  assert.ok(recent[0].at > recent[9].at, "newest row first");
  assert.equal(recent[1].workflowName, "Missed-call text-back");
  assert.equal(recent[2].workflowName, "Booking and reminders");
  assert.equal(workflowDisplayName("sub-nurture"), "Follow-up");
  assert.equal(workflowDisplayName("unknown-workflow"), "unknown-workflow");
});

test("each card gets its newest run and the count it handled", () => {
  const rows = [
    run({ workflow: "pr-axis-missed-call", created_at: "2026-12-22T09:00:00.000Z", detail: { sent: 1 } }),
    run({ workflow: "pr-axis-missed-call", created_at: "2026-12-22T11:00:00.000Z", detail: { sent: 4 } }),
    run({ workflow: "pr-axis-review-request", created_at: "2026-12-22T08:00:00.000Z", status: "skipped" }),
  ];
  const cards = buildWorkflowCards(rows, false);
  const missed = cards.find((card) => card.name === "Missed-call text-back");
  assert.equal(missed.lastRun.at, "2026-12-22T11:00:00.000Z");
  assert.equal(missed.lastRun.outcome.label, "Sent 4");
  assert.equal(missed.lastRun.outcome.count, 4);
  const review = cards.find((card) => card.name === "Review request");
  assert.equal(review.lastRun.outcome.label, "Nothing to send");
  assert.equal(review.lastRun.outcome.count, 0);
  const stale = cards.find((card) => card.name === "Stale-lead alert");
  assert.equal(stale.lastRun, null);
});

test("empty and broken states have plain lines and one next step", () => {
  assert.equal(WORKFLOW_COPY.noPlanTitle, "No workflows on this plan");
  assert.match(WORKFLOW_COPY.noPlanBody, /plan/);
  assert.equal(WORKFLOW_COPY.mailTitle, "Mail is not set up");
  assert.match(WORKFLOW_COPY.mailBody, /sender address/);
  assert.equal(WORKFLOW_COPY.pausedTitle, "Workflows are off");
  assert.match(WORKFLOW_COPY.pausedBody, /Turn them on/);
  assert.equal(WORKFLOW_COPY.recentEmptyTitle, "No workflow has run yet.");

  const emptyHtml = renderToStaticMarkup(
    createElement(WorkflowRecentRuns, { runs: [], timeZone: "UTC" }),
  );
  assert.ok(emptyHtml.includes("No workflow has run yet."));
  assert.ok(emptyHtml.includes("Recent runs"));

  const cardHtml = renderToStaticMarkup(
    createElement(WorkflowCard, {
      card: buildWorkflowCards([], false)[0],
      timeZone: "UTC",
    }),
  );
  assert.ok(cardHtml.includes("Missed-call text-back"));
  assert.ok(cardHtml.includes("On"));
  assert.ok(cardHtml.includes("Has not run yet."));
  assert.ok(cardHtml.includes("Items handled:"));
  assert.ok(cardHtml.includes("pr-axis-missed-call"));
  assert.equal(cardHtml.includes("shadow-"), false);
});

test("the switch writes tenants.workflows_paused, the same flag the job reads", () => {
  const db = readFileSync("lib/db/workflows.ts", "utf8");
  const action = readFileSync("app/(client)/workflows/actions.ts", "utf8");
  const view = readFileSync("components/client/workflows/WorkflowsSwitch.tsx", "utf8");
  const page = readFileSync("app/(client)/workflows/page.tsx", "utf8");
  const triggers = readFileSync("lib/n8n/triggers.ts", "utf8");
  const runner = readFileSync("lib/automations-runner.ts", "utf8");

  assert.match(db, /\.from\("tenants"\)/);
  assert.match(db, /workflows_paused: paused/);
  assert.match(db, /\.eq\("id", tenantId\)/);
  assert.match(action, /role !== "client_admin"/);
  assert.match(action, /Only the business owner can change workflows/);
  assert.match(action, /setWorkflowsPaused\(/);
  assert.match(action, /revalidatePath\("\/workflows"\)/);
  assert.match(view, /OptimisticSwitch/);
  assert.match(view, /saveWorkflowsEnabledAction/);
  assert.match(view, /value=\{!paused\}/);
  assert.match(page, /WorkflowsSwitch/);
  assert.match(page, /readWorkflowOverview\(supabase, tenant\.id/);
  assert.match(triggers, /tenant\.workflows_paused/);
  assert.match(runner, /tenant\.data\.workflows_paused/);
});

test("the page is owner only, reached from Automations, and uses native styling", () => {
  const page = readFileSync("app/(client)/workflows/page.tsx", "utf8");
  const automations = readFileSync("app/(client)/automations/page.tsx", "utf8");
  const card = readFileSync("components/client/workflows/WorkflowCard.tsx", "utf8");
  const recent = readFileSync("components/client/workflows/WorkflowRecentRuns.tsx", "utf8");

  assert.match(page, /const \{ tenant, role \} = session\.data;/);
  assert.match(page, /if \(role !== "client_admin"\) notFound\(\);/);
  assert.match(page, /backHref="\/automations"/);
  assert.match(page, /platformFromAddress\(\)/);
  assert.match(page, /WORKFLOW_COPY\.mailTitle/);
  assert.match(page, /WORKFLOW_COPY\.pausedTitle/);
  assert.match(page, /WORKFLOW_COPY\.noPlanTitle/);
  assert.match(page, /min-h-11/);
  assert.equal(page.includes("shadow-"), false);
  assert.equal(page.includes("rounded-["), false);
  assert.equal(card.includes("shadow-"), false);
  assert.equal(recent.includes("shadow-"), false);

  assert.match(automations, /href="\/workflows"/);
  assert.match(automations, /role === "client_admin"/);
  assert.match(automations, /min-h-11/);
});
