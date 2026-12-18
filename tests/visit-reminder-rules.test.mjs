import { test } from "bun:test";
import assert from "node:assert/strict";
import {
  AUTOMATION_FORM,
  AUTOMATION_SKIP_COPY,
  AUTOMATION_TRIGGER_OPTIONS,
  automationSummary,
  validateAutomationInput,
  visitReminderTimingLabel,
} from "@/lib/automations";

const TEMPLATE_ID = "11111111-1111-4111-8111-111111111111";

test("Visit coming up is one trigger option and defaults to 24 hours before", () => {
  const option = AUTOMATION_TRIGGER_OPTIONS.find((entry) => entry.value === "visit_coming_up");
  assert.ok(option);
  assert.equal(option.label, "Visit coming up");
  assert.equal(option.needsStage, false);

  const parsed = validateAutomationInput({
    name: "Remind before a visit",
    triggerType: "visit_coming_up",
    delayMinutes: 0,
    steps: [{ action: "send_email", templateId: TEMPLATE_ID }],
  });
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.equal(parsed.data.visitHoursBefore, 24);

  const twoHours = validateAutomationInput({
    name: "Remind two hours before",
    triggerType: "visit_coming_up",
    delayMinutes: 0,
    visitHoursBefore: 2,
    steps: [{ action: "send_email", templateId: TEMPLATE_ID }],
  });
  assert.equal(twoHours.ok, true);
  if (twoHours.ok) assert.equal(twoHours.data.visitHoursBefore, 2);
});

test("hours before the visit must be a whole number from 1 to 720", () => {
  for (const bad of [0, -1, 1.5, 721]) {
    const result = validateAutomationInput({
      name: "Bad reminder time",
      triggerType: "visit_coming_up",
      delayMinutes: 0,
      visitHoursBefore: bad,
      steps: [{ action: "send_email", templateId: TEMPLATE_ID }],
    });
    assert.equal(result.ok, false, String(bad));
    if (!result.ok) {
      assert.ok(result.errors.visitHoursBefore);
      assert.match(result.errors.visitHoursBefore, /hour/i);
    }
  }

  const missing = validateAutomationInput({
    name: "Missing reminder time",
    triggerType: "visit_coming_up",
    delayMinutes: 0,
    visitHoursBefore: Number.NaN,
    steps: [{ action: "send_email", templateId: TEMPLATE_ID }],
  });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.errors.visitHoursBefore, AUTOMATION_FORM.visitHoursRequired);
});

test("the timeline line reads hours before the visit", () => {
  assert.equal(visitReminderTimingLabel(24), "24 hours before the visit");
  assert.equal(visitReminderTimingLabel(2), "2 hours before the visit");
  assert.equal(visitReminderTimingLabel(1), "1 hour before the visit");
  assert.equal(
    automationSummary(
      {
        triggerType: "visit_coming_up",
        delayMinutes: 0,
        visitHoursBefore: 2,
        steps: [{ action: "send_email", templateId: TEMPLATE_ID }],
      },
      { [TEMPLATE_ID]: "Visit reminder" },
    ),
    "Visit coming up, 2 hours before the visit: Send email: Visit reminder",
  );
});

test("skip lines are short and plain", () => {
  assert.equal(AUTOMATION_SKIP_COPY.mailNotSetUp, "The business has no mail sending set up.");
  assert.equal(AUTOMATION_SKIP_COPY.visitCancelled, "The visit was cancelled.");
  assert.equal(AUTOMATION_SKIP_COPY.visitPast, "The visit has already started.");
  assert.equal(AUTOMATION_SKIP_COPY.visitSoon, "The visit starts too soon for this reminder.");
});
