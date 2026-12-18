import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  AUTOMATION_LIST_EMPTY,
  automationEmptyLine,
  automationLastRun,
  automationTemplateLine,
  automationTemplateNames,
  automationTriggerPlain,
  filterAutomations,
  latestAutomationRuns,
} from "@/lib/automation-list";

const templates = {
  "template-welcome": "Welcome email",
  "template-visit": "Visit reminder",
};

const automations = [
  {
    id: "quote",
    name: "Thank the customer",
    active: true,
    triggerType: "quote_accepted",
    triggerStageId: null,
    delayMinutes: 0,
    visitHoursBefore: 24,
    steps: [{ action: "send_email", templateId: "template-welcome" }],
  },
  {
    id: "visit",
    name: "Remind before a visit",
    active: false,
    triggerType: "visit_coming_up",
    triggerStageId: null,
    delayMinutes: 0,
    visitHoursBefore: 24,
    steps: [{ action: "send_email", templateId: "template-visit" }],
  },
  {
    id: "note",
    name: "Stage follow-up",
    active: true,
    triggerType: "deal_stage_changed",
    triggerStageId: "stage-1",
    delayMinutes: 60,
    visitHoursBefore: 24,
    steps: [{ action: "add_note", text: "Call the customer." }],
  },
];

test("search matches automation name and template name without case", () => {
  assert.deepEqual(
    filterAutomations(automations, { query: "thank", templateNames: templates }).map((row) => row.id),
    ["quote"],
  );
  assert.deepEqual(
    filterAutomations(automations, { query: "VISIT REMINDER", templateNames: templates }).map(
      (row) => row.id,
    ),
    ["visit"],
  );
  assert.deepEqual(
    filterAutomations(automations, { query: "nothing here", templateNames: templates }),
    [],
  );
});

test("the On and Off filter narrows the list", () => {
  assert.deepEqual(
    filterAutomations(automations, { status: "on", templateNames: templates }).map((row) => row.id),
    ["quote", "note"],
  );
  assert.deepEqual(
    filterAutomations(automations, { status: "off", templateNames: templates }).map((row) => row.id),
    ["visit"],
  );
  assert.deepEqual(
    filterAutomations(automations, { query: "remind", status: "on", templateNames: templates }),
    [],
  );
});

test("triggers read in plain words and each row names its template", () => {
  assert.equal(
    automationTriggerPlain(automations[0]),
    "Quote accepted",
  );
  assert.equal(
    automationTriggerPlain(automations[1]),
    "Visit coming up 24 hours before the visit",
  );
  assert.equal(
    automationTriggerPlain(automations[2], { "stage-1": "Booked" }),
    "Deal stage changed to Booked, after 1 hour",
  );
  assert.equal(automationTemplateLine(automations[0], templates), "Welcome email");
  assert.equal(automationTemplateLine(automations[2], templates), "No template email; adds a note only.");
  assert.deepEqual(
    automationTemplateNames(
      { steps: [{ action: "send_email", templateId: "missing" }] },
      templates,
    ),
    ["Deleted template"],
  );
});

test("the empty lines use plain words and the count line covers searches", () => {
  assert.equal(AUTOMATION_LIST_EMPTY.search, "No automations match that search.");
  assert.equal(
    automationEmptyLine({ total: 3, query: "none" }),
    "No automations match that search.",
  );
  assert.equal(automationEmptyLine({ total: 3, status: "on" }), "No automations are on yet.");
  assert.equal(automationEmptyLine({ total: 3, status: "off" }), "No automations are off.");
  assert.match(automationEmptyLine({ total: 0 }), /No automations yet/);
});

test("last run shows sent, skipped reason, failure, held and never run", () => {
  assert.deepEqual(automationLastRun(null), {
    at: null,
    tone: "neutral",
    label: "Has not run yet.",
    detail: null,
  });
  const sent = automationLastRun({
    id: "one",
    automationId: "quote",
    automationName: "Thank the customer",
    trigger: "Quote accepted",
    at: "2026-12-18T10:00:00.000Z",
    createdAt: "2026-12-18T09:59:00.000Z",
    result: "Successful",
    tone: "ok",
    reason: null,
    heldNote: null,
    steps: [{ key: "a", index: 0, status: "ok", text: "Sent the template email: Welcome email" }],
  });
  assert.equal(sent.label, "Sent");
  assert.equal(sent.tone, "ok");
  assert.equal(sent.at, "2026-12-18T10:00:00.000Z");

  const skipped = automationLastRun({
    id: "two",
    automationId: "visit",
    automationName: "Remind before a visit",
    trigger: "Visit coming up",
    at: "2026-12-18T10:00:00.000Z",
    createdAt: "2026-12-18T09:59:00.000Z",
    result: "Failed",
    tone: "danger",
    reason: "The visit was cancelled.",
    heldNote: null,
    steps: [
      {
        key: "b",
        index: 0,
        status: "skipped",
        text: "Skipped: The visit was cancelled.",
      },
    ],
  });
  assert.equal(skipped.label, "Skipped: The visit was cancelled.");
  assert.equal(skipped.tone, "warn");

  const held = automationLastRun({
    id: "three",
    automationId: "quote",
    automationName: "Thank the customer",
    trigger: "Quote accepted",
    at: "2026-12-18T10:00:00.000Z",
    createdAt: "2026-12-18T10:00:00.000Z",
    result: "Held",
    tone: "warn",
    reason: null,
    heldNote: "Held until 08:00 because quiet hours run from 21:00 to 08:00.",
    steps: [{ key: "c", index: 0, status: "held", text: "Waiting to send the template email" }],
  });
  assert.equal(held.label, "Held for quiet hours");
  assert.match(held.detail ?? "", /Held until 08:00/);

  const note = automationLastRun({
    id: "four",
    automationId: "note",
    automationName: "Stage follow-up",
    trigger: "Deal stage changed",
    at: "2026-12-18T10:00:00.000Z",
    createdAt: "2026-12-18T09:59:00.000Z",
    result: "Successful",
    tone: "ok",
    reason: null,
    heldNote: null,
    steps: [{ key: "d", index: 0, status: "ok", text: "Added the note" }],
  });
  assert.equal(note.label, "Ran");
});

test("latestAutomationRuns keeps the newest entry for each automation", () => {
  const base = {
    trigger: "Quote accepted",
    createdAt: "2026-12-18T09:00:00.000Z",
    result: "Successful",
    tone: "ok",
    reason: null,
    heldNote: null,
    steps: [],
  };
  const latest = latestAutomationRuns([
    { ...base, id: "new", automationId: "a", automationName: "A", at: "2026-12-18T10:00:00.000Z" },
    { ...base, id: "old", automationId: "a", automationName: "A", at: "2026-12-18T09:00:00.000Z" },
    { ...base, id: "other", automationId: "b", automationName: "B", at: "2026-12-18T08:00:00.000Z" },
  ]);
  assert.equal(latest.a?.id, "new");
  assert.equal(latest.b?.id, "other");
});

test("the Automations list uses count, search, On/Off filter, row details and 44 px targets", () => {
  const list = readFileSync("components/client/automations/AutomationList.tsx", "utf8");
  const workspace = readFileSync("components/client/automations/AutomationsWorkspace.tsx", "utf8");
  const page = readFileSync("app/(client)/automations/page.tsx", "utf8");

  assert.match(list, /listCountLine\(/);
  assert.match(list, /label="Search automations"/);
  assert.match(list, /placeholder="Automation or template name"/);
  assert.match(list, /label="On or off"/);
  assert.match(list, /automationTriggerPlain/);
  assert.match(list, /automationTemplateLine/);
  assert.match(list, /automationLastRun/);
  assert.match(list, /formatDateTime/);
  assert.match(list, /automationEmptyLine/);
  assert.match(list, /OptimisticSwitch/);
  assert.match(list, /min-h-11/);
  assert.match(list, /New automation/);
  assert.match(workspace, /<AutomationList/);
  assert.match(workspace, /<AutomationRunLog/);
  assert.match(page, /lastRuns=\{lastRuns\}/);
  assert.match(page, /listAutomationRunLogRows\(supabase, tenant\.id, 1, automation\.id\)/);
});
