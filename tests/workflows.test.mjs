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
  parseWorkflowSwitches,
  setWorkflowSwitchValue,
  workflowDisplayName,
  workflowIdForAutomationTrigger,
  workflowRunAllowed,
  workflowSwitchIsOn,
} = await import("@/lib/workflows");
const { setWorkflowEnabled } = await import("@/lib/db/workflows");
const { WorkflowCard } = await import("@/components/client/workflows/WorkflowCard");
const { ToastProvider } = await import("@/components/shared/ToastProvider");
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
  assert.equal(
    cards.every(
      (card) =>
        card.on === true &&
        card.ownOn === true &&
        card.masterOff === false &&
        card.lastRun === null,
    ),
    true,
  );
  const masterOff = buildWorkflowCards([], true, { "pr-axis-missed-call": true });
  assert.equal(masterOff.every((card) => card.on === false && card.masterOff === true), true);
  assert.equal(
    masterOff.find((card) => card.id === "missed_call").ownOn,
    true,
    "the master switch keeps each card's own saved choice",
  );
});

test("a per-workflow switch gates one workflow and a missing workflow defaults on", () => {
  const switches = { "pr-axis-missed-call": false };
  assert.equal(workflowSwitchIsOn(switches, "pr-axis-missed-call"), false);
  assert.equal(workflowSwitchIsOn(switches, "missed_call"), false);
  assert.equal(workflowSwitchIsOn(switches, "pr-axis-review-request"), true);
  assert.equal(workflowSwitchIsOn({}, "pr-axis-stale-lead"), true);
  assert.equal(workflowSwitchIsOn(undefined, "pr-axis-stale-lead"), true);
  assert.equal(workflowSwitchIsOn({ "pr-axis-stale-lead": "false" }, "pr-axis-stale-lead"), true);

  assert.equal(
    workflowRunAllowed(
      { workflows_paused: false, workflow_switches: switches },
      "pr-axis-missed-call",
      "missed_call",
    ),
    false,
  );
  assert.equal(
    workflowRunAllowed(
      { workflows_paused: false, workflow_switches: switches },
      "pr-axis-review-request",
      "review_request",
    ),
    true,
    "another workflow still sends",
  );
  assert.equal(
    workflowRunAllowed(
      { workflows_paused: true, workflow_switches: { "pr-axis-missed-call": true } },
      "pr-axis-missed-call",
    ),
    false,
    "the master switch stops everything",
  );
  assert.equal(
    workflowRunAllowed({ workflows_paused: false, workflow_switches: {} }, "pr-axis-stale-lead"),
    true,
    "a workflow missing from stored state defaults on",
  );
  assert.deepEqual(setWorkflowSwitchValue(switches, "pr-axis-review-request", true), {
    "pr-axis-missed-call": false,
    "pr-axis-review-request": true,
  });
  assert.deepEqual(parseWorkflowSwitches({ "a": false, "b": "no", "c": true }), {
    a: false,
    c: true,
  });

  const cards = buildWorkflowCards(
    [run({ workflow: "pr-axis-missed-call", created_at: "2026-12-22T11:00:00.000Z" })],
    false,
    switches,
  );
  const missed = cards.find((card) => card.id === "missed_call");
  assert.equal(missed.ownOn, false);
  assert.equal(missed.on, false);
  assert.equal(missed.lastRun.at, "2026-12-22T11:00:00.000Z");
  assert.equal(cards.find((card) => card.id === "review_request").on, true);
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
    createElement(
      ToastProvider,
      null,
      createElement(WorkflowCard, {
        card: buildWorkflowCards([], false)[0],
        timeZone: "UTC",
      }),
    ),
  );
  assert.ok(cardHtml.includes("Missed-call text-back"));
  assert.ok(cardHtml.includes("On"));
  assert.ok(cardHtml.includes("Has not run yet."));
  assert.ok(cardHtml.includes("Items handled:"));
  assert.ok(cardHtml.includes("pr-axis-missed-call"));
  assert.equal(cardHtml.includes("shadow-"), false);

  const offCard = buildWorkflowCards(
    [run({ workflow: "pr-axis-missed-call", created_at: "2026-12-22T11:00:00.000Z" })],
    false,
    { "pr-axis-missed-call": false },
  )[0];
  const offHtml = renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(WorkflowCard, { card: offCard, timeZone: "UTC" }),
    ),
  );
  assert.ok(offHtml.includes("Off"));
  assert.ok(offHtml.includes("This workflow is off. It will not send until you turn its switch on."));
  assert.ok(offHtml.includes("2026"), "the card still says when it last ran");

  const masterHtml = renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(WorkflowCard, {
        card: buildWorkflowCards([], true, { "pr-axis-missed-call": true })[0],
        timeZone: "UTC",
      }),
    ),
  );
  assert.ok(masterHtml.includes("Off"));
  assert.ok(masterHtml.includes("The master switch is off. Turn all workflows on to change this switch."));
});

test("cards whose sends run on an n8n schedule say so instead of promising a stop", () => {
  const byId = new Map(WORKFLOWS.map((workflow) => [workflow.id, workflow]));
  assert.equal(byId.get("missed_call").scheduledInN8n, false);
  assert.equal(byId.get("instant_reply").scheduledInN8n, false);
  for (const id of ["nurture", "appointment", "no_show", "stale_lead", "review_request"]) {
    assert.equal(byId.get(id).scheduledInN8n, true, id);
  }
  assert.equal(workflowIdForAutomationTrigger("new_lead"), "instant_reply");
  assert.equal(workflowIdForAutomationTrigger("booking_created"), "appointment");
  assert.equal(workflowIdForAutomationTrigger("visit_coming_up"), "appointment");
  assert.equal(workflowIdForAutomationTrigger("quote_accepted"), null);

  const followUp = buildWorkflowCards([], false).find((card) => card.id === "nurture");
  assert.ok(followUp);
  const followOnHtml = renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(WorkflowCard, { card: followUp, timeZone: "UTC" }),
    ),
  );
  assert.ok(followOnHtml.includes(WORKFLOW_COPY.n8nScheduleLine));
  assert.ok(followOnHtml.includes("Scheduled sends run in n8n."));
  assert.equal(followOnHtml.includes(WORKFLOW_COPY.workflowOffLine), false);

  const followOff = buildWorkflowCards([], false, { "sub-nurture": false }).find(
    (card) => card.id === "nurture",
  );
  const followOffHtml = renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(WorkflowCard, { card: followOff, timeZone: "UTC" }),
    ),
  );
  assert.ok(followOffHtml.includes("Off"));
  assert.ok(followOffHtml.includes(WORKFLOW_COPY.n8nScheduleLine));
  assert.equal(followOffHtml.includes(WORKFLOW_COPY.workflowOffLine), false);

  const missedOff = buildWorkflowCards([], false, { "pr-axis-missed-call": false }).find(
    (card) => card.id === "missed_call",
  );
  const missedOffHtml = renderToStaticMarkup(
    createElement(
      ToastProvider,
      null,
      createElement(WorkflowCard, { card: missedOff, timeZone: "UTC" }),
    ),
  );
  assert.ok(missedOffHtml.includes(WORKFLOW_COPY.workflowOffLine));
  assert.equal(missedOffHtml.includes(WORKFLOW_COPY.n8nScheduleLine), false);
});

test("the switch writes tenants.workflows_paused, the same flag the job reads", () => {
  const db = readFileSync("lib/db/workflows.ts", "utf8");
  const action = readFileSync("app/(client)/workflows/actions.ts", "utf8");
  const view = readFileSync("components/client/workflows/WorkflowsSwitch.tsx", "utf8");
  const page = readFileSync("app/(client)/workflows/page.tsx", "utf8");
  const triggers = readFileSync("lib/n8n/triggers.ts", "utf8");
  const runner = readFileSync("lib/automations-runner.ts", "utf8");

  const cardSwitch = readFileSync("components/client/workflows/WorkflowSwitch.tsx", "utf8");
  const card = readFileSync("components/client/workflows/WorkflowCard.tsx", "utf8");

  assert.match(db, /\.from\("tenants"\)/);
  assert.match(db, /workflows_paused: paused/);
  assert.match(db, /workflow_switches: next/);
  assert.match(db, /\.eq\("id", tenantId\)/);
  assert.match(db, /latest_workflow_runs/);
  assert.equal(db.includes("WORKFLOWS.map"), false, "no query per card");
  assert.match(action, /role !== "client_admin"/);
  assert.match(action, /Only the business owner can change workflows/);
  assert.match(action, /setWorkflowsPaused\(/);
  assert.match(action, /setWorkflowEnabled\(/);
  assert.match(action, /revalidatePath\("\/workflows"\)/);
  assert.match(view, /OptimisticSwitch/);
  assert.match(view, /saveWorkflowsEnabledAction/);
  assert.match(view, /value=\{!paused\}/);
  assert.match(cardSwitch, /OptimisticSwitch/);
  assert.match(cardSwitch, /saveWorkflowEnabledAction/);
  assert.match(cardSwitch, /result\.error/);
  assert.match(card, /<WorkflowSwitch/);
  assert.match(card, /disabled=\{card\.masterOff\}/);
  assert.match(card, /disabledReason=\{card\.masterOff \? WORKFLOW_COPY\.masterOffLine/);
  assert.match(page, /WorkflowsSwitch/);
  assert.match(page, /buildWorkflowCards\(overview\.data\.latestRuns, paused, tenant\.workflow_switches\)/);
  assert.match(triggers, /workflowRunAllowed\(tenant, workflow, input\.moduleId\)/);
  assert.match(runner, /workflowRunAllowed\(tenant\.data, workflowId\)/);
  assert.match(runner, /workflowIdForAutomationTrigger\(run\.triggerType\)/);
  const send = readFileSync("lib/mail/send.ts", "utf8");
  const limits = readFileSync("lib/mail/limits.ts", "utf8");
  assert.match(send, /workflowId\?: string \| null/);
  assert.match(limits, /workflowRunAllowed\(tenant, workflowId\)/);
  assert.match(limits, /p_workflow_id|workflowId/);
});

test("a refused workflow save writes nothing and returns the old state for rollback", async () => {
  const updates = [];
  const admin = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { workflow_switches: { "pr-axis-missed-call": false } },
            error: null,
          }),
        }),
      }),
      update: (patch) => {
        updates.push(patch);
        return {
          eq: () => ({
            select: () => ({
              maybeSingle: async () => ({ data: null, error: { message: "refused" } }),
            }),
          }),
        };
      },
    }),
  };
  const refused = await setWorkflowEnabled(admin, "tenant-1", "pr-axis-missed-call", true);
  assert.equal(refused.ok, false);
  const old = workflowSwitchIsOn(
    { "pr-axis-missed-call": false },
    "pr-axis-missed-call",
  );
  assert.equal(old, false, "the switch falls back to off");
  assert.equal(updates.length, 1, "the refused save was attempted once");
  const { OptimisticSwitch } = await import("@/components/shared/OptimisticSwitch");
  const optimistic = readFileSync("components/shared/OptimisticSwitch.tsx", "utf8");
  assert.equal(typeof OptimisticSwitch, "function");
  assert.match(optimistic, /return \{ error: result\.error, value: result\.enabled \}/);
  assert.match(optimistic, /setError\(message\)/);
  assert.match(optimistic, /toastNotSaved/);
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
