import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  AUTOMATION_RUN_LOG_EMPTY,
  buildAutomationRunLog,
  formatRunDelay,
  heldUntilLabel,
  isQuietHours,
  lateDelayNote,
  scheduleAutomationRun,
} from "@/lib/automation-run-log";

function row(overrides = {}) {
  return {
    id: `run-${Math.random()}`,
    automationId: "automation-1",
    triggerType: "new_lead",
    sourceRecordId: "source-1",
    stepIndex: 0,
    action: { action: "add_note", text: "Note" },
    status: "ok",
    dueAt: "2026-12-17T10:00:00.000Z",
    originalDueAt: "2026-12-17T10:00:00.000Z",
    heldUntil: null,
    error: null,
    createdAt: "2026-12-17T10:00:00.000Z",
    updatedAt: "2026-12-17T10:00:00.000Z",
    finishedAt: "2026-12-17T10:00:00.000Z",
    ...overrides,
  };
}

test("quiet hours run from 21:00 to 08:00 local time and schedule the next 08:00", () => {
  const manila = "Asia/Manila";
  assert.equal(isQuietHours(new Date("2026-12-17T12:59:00.000Z"), manila), false);
  assert.equal(isQuietHours(new Date("2026-12-17T13:00:00.000Z"), manila), true);
  assert.equal(isQuietHours(new Date("2026-12-17T23:59:00.000Z"), manila), true);
  assert.equal(isQuietHours(new Date("2026-12-18T00:00:00.000Z"), manila), false);

  const evening = scheduleAutomationRun(new Date("2026-12-17T14:00:00.000Z"), manila);
  assert.equal(evening.dueAt.toISOString(), "2026-12-18T00:00:00.000Z");
  assert.equal(evening.heldUntil?.toISOString(), "2026-12-18T00:00:00.000Z");
  assert.equal(evening.originalDueAt.toISOString(), "2026-12-17T14:00:00.000Z");

  const early = scheduleAutomationRun(new Date("2026-12-17T18:00:00.000Z"), manila);
  assert.equal(early.dueAt.toISOString(), "2026-12-18T00:00:00.000Z");
  assert.equal(early.originalDueAt.toISOString(), "2026-12-17T18:00:00.000Z");

  const daytime = scheduleAutomationRun(new Date("2026-12-17T12:30:00.000Z"), manila);
  assert.equal(daytime.dueAt.toISOString(), "2026-12-17T12:30:00.000Z");
  assert.equal(daytime.heldUntil, null);
});

test("held runs show Held with 08:00 and the reason, and late runs show the delay", () => {
  const pending = row({
    status: "pending",
    action: { action: "send_email", templateId: "template-1" },
    dueAt: "2026-12-18T00:00:00.000Z",
    originalDueAt: "2026-12-17T14:00:00.000Z",
    heldUntil: "2026-12-18T00:00:00.000Z",
    createdAt: "2026-12-17T14:00:00.000Z",
    updatedAt: "2026-12-17T14:00:00.000Z",
    finishedAt: null,
  });
  const held = buildAutomationRunLog({
    rows: [pending],
    automationNames: { "automation-1": "Welcome a new lead" },
    templateNames: { "template-1": "Welcome email" },
    timeZone: "Asia/Manila",
    limit: 50,
  });
  assert.equal(held.entries.length, 1);
  assert.equal(held.entries[0].result, "Held");
  assert.equal(held.entries[0].tone, "warn");
  assert.equal(
    held.entries[0].heldNote,
    "Held until 08:00 on Dec 18 because quiet hours run from 21:00 to 08:00.",
  );
  assert.equal(held.entries[0].steps[0].text, "Waiting to send the template email");

  const finished = {
    ...pending,
    status: "ok",
    updatedAt: "2026-12-18T00:00:00.000Z",
    finishedAt: "2026-12-18T00:00:00.000Z",
  };
  const late = buildAutomationRunLog({
    rows: [finished],
    automationNames: { "automation-1": "Welcome a new lead" },
    templateNames: { "template-1": "Welcome email" },
    timeZone: "Asia/Manila",
    limit: 50,
  });
  assert.equal(late.entries[0].result, "Successful");
  assert.equal(late.entries[0].tone, "ok");
  assert.equal(
    late.entries[0].heldNote,
    "Went out late by 10 hours because quiet hours run from 21:00 to 08:00.",
  );
  assert.equal(late.entries[0].steps[0].text, "Sent the template email: Welcome email");
  assert.equal(heldUntilLabel("2026-12-18T00:00:00.000Z", "2026-12-18T00:00:00.000Z", "Asia/Manila"), "08:00");
  assert.equal(lateDelayNote("2026-12-18T00:00:00.000Z", "2026-12-18T00:00:00.000Z"), null);
  assert.equal(formatRunDelay(600), "10 hours");
  assert.equal(formatRunDelay(90), "1 hour 30 minutes");
});

test("successful, skipped and failed steps map to the three results without hiding a failure", () => {
  const successRows = [
    row({
      id: "step-1",
      stepIndex: 0,
      action: { action: "send_email", templateId: "template-1" },
      status: "ok",
      finishedAt: "2026-12-17T10:00:01.000Z",
    }),
    row({
      id: "step-2",
      stepIndex: 1,
      action: { action: "add_note", text: "Follow up" },
      status: "ok",
      finishedAt: "2026-12-17T10:00:02.000Z",
    }),
  ];
  const success = buildAutomationRunLog({
    rows: successRows,
    automationNames: { "automation-1": "Welcome" },
    templateNames: { "template-1": "Welcome email" },
    timeZone: "UTC",
    limit: 50,
  });
  assert.equal(success.entries.length, 1);
  assert.equal(success.entries[0].result, "Successful");
  assert.equal(success.entries[0].reason, null);
  assert.deepEqual(
    success.entries[0].steps.map((step) => step.text),
    ["Sent the template email: Welcome email", "Added the note"],
  );
  assert.equal(success.entries[0].at, "2026-12-17T10:00:02.000Z");

  const skipped = buildAutomationRunLog({
    rows: [
      row({
        status: "skipped",
        error: "The contact has no email address.",
        action: { action: "send_email", templateId: "template-1" },
      }),
    ],
    automationNames: { "automation-1": "Welcome" },
    templateNames: {},
    timeZone: "UTC",
    limit: 50,
  });
  assert.equal(skipped.entries[0].result, "Failed");
  assert.equal(skipped.entries[0].tone, "danger");
  assert.equal(skipped.entries[0].reason, "The contact has no email address.");
  assert.equal(
    skipped.entries[0].steps[0].text,
    "Skipped: The contact has no email address.",
  );

  const failed = buildAutomationRunLog({
    rows: [row({ status: "failed", error: "The template email could not be read." })],
    automationNames: { "automation-1": "Welcome" },
    templateNames: {},
    timeZone: "UTC",
    limit: 50,
  });
  assert.equal(failed.entries[0].result, "Failed");
  assert.equal(failed.entries[0].reason, "The template email could not be read.");
  assert.equal(failed.entries[0].steps[0].text, "Failed: The template email could not be read.");

  const ignored = buildAutomationRunLog({
    rows: [
      row({ status: "pending", heldUntil: null }),
      row({ status: "running" }),
    ],
    automationNames: {},
    templateNames: {},
    timeZone: "UTC",
    limit: 50,
  });
  assert.deepEqual(ignored.entries, []);
});

test("runs group steps, sort newest first, and page at 50 with Show more state", () => {
  const rows = [];
  for (let index = 0; index < 55; index += 1) {
    const minute = String(index).padStart(2, "0");
    const at = `2026-12-17T10:${minute}:00.000Z`;
    rows.push(
      row({
        id: `group-${index}-a`,
        automationId: `automation-${index}`,
        sourceRecordId: `source-${index}`,
        stepIndex: 0,
        createdAt: at,
        updatedAt: at,
        finishedAt: at,
      }),
      row({
        id: `group-${index}-b`,
        automationId: `automation-${index}`,
        sourceRecordId: `source-${index}`,
        stepIndex: 1,
        action: { action: "send_email", templateId: "template-1" },
        createdAt: at,
        updatedAt: at,
        finishedAt: at,
      }),
    );
  }
  const firstPage = buildAutomationRunLog({
    rows,
    automationNames: {},
    templateNames: {},
    timeZone: "UTC",
    limit: 50,
  });
  assert.equal(firstPage.entries.length, 50);
  assert.equal(firstPage.hasMore, true);
  assert.equal(firstPage.entries[0].automationId, "automation-54");
  assert.equal(firstPage.entries[0].steps.length, 2);
  assert.ok(firstPage.entries[0].at > firstPage.entries[1].at);

  const all = buildAutomationRunLog({
    rows,
    automationNames: {},
    templateNames: {},
    timeZone: "UTC",
    limit: 100,
  });
  assert.equal(all.entries.length, 55);
  assert.equal(all.hasMore, false);
});

test("the page has the run log section, exact empty line, read-only paging and quiet-hours wiring", () => {
  assert.equal(AUTOMATION_RUN_LOG_EMPTY, "No automation has run yet.");
  const logSource = readFileSync(
    "components/client/automations/AutomationRunLog.tsx",
    "utf8",
  );
  const workspaceSource = readFileSync(
    "components/client/automations/AutomationsWorkspace.tsx",
    "utf8",
  );
  const pageSource = readFileSync("app/(client)/automations/page.tsx", "utf8");
  const runnerSource = readFileSync("lib/automations-runner.ts", "utf8");
  const dbSource = readFileSync("lib/db/automations.ts", "utf8");

  assert.match(logSource, /Run log/);
  assert.match(logSource, /AUTOMATION_RUN_LOG_EMPTY/);
  assert.match(logSource, /Show more/);
  assert.match(logSource, /min-h-11/);
  assert.match(logSource, /\?log=/);
  assert.match(workspaceSource, /AutomationRunLog/);
  assert.match(pageSource, /buildAutomationRunLog/);
  assert.match(pageSource, /listAutomationRunLogRows/);
  assert.match(pageSource, /AUTOMATION_RUN_LOG_PAGE_SIZE/);
  assert.match(runnerSource, /scheduleAutomationRun/);
  assert.match(runnerSource, /isQuietHours/);
  assert.match(runnerSource, /holdAutomationRun/);
  assert.match(dbSource, /original_due_at/);
  assert.match(dbSource, /held_until/);
  assert.match(dbSource, /finished_at/);
});
