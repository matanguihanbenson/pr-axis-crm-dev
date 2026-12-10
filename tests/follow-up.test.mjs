import test from "node:test";
import assert from "node:assert/strict";
import { dueGroup, followUpChange, followUpFields } from "../lib/follow-up.ts";

test("rescheduling leaves pipeline stage and prior outcome untouched", () => {
  const owner = "06c50b69-3250-41a2-9f98-6b1842ea250a";
  const change = {
    kind: "save",
    description: " Call back ",
    owner,
    due: "2026-12-10",
  };
  assert.deepEqual(followUpFields(followUpChange.parse(change)), {
    next_action: "Call back",
    action_owner: owner,
    action_due: "2026-12-10",
  });
  assert.equal(
    followUpChange.safeParse({ ...change, due: "2026-02-30" }).success,
    false,
  );
});

test("completion requires an outcome and clears only the current action", () => {
  assert.equal(
    followUpChange.safeParse({ kind: "complete", outcome: " " }).success,
    false,
  );
  assert.deepEqual(
    followUpFields(
      followUpChange.parse({ kind: "complete", outcome: "Booked" }),
    ),
    {
      next_action: null,
      action_owner: null,
      action_due: null,
      last_follow_up_outcome: "Booked",
    },
  );
});

test("calendar dates group against the supplied business day", () => {
  assert.deepEqual(
    ["2026-12-08", "2026-12-09", "2026-12-10"].map((date) =>
      dueGroup(date, "2026-12-09"),
    ),
    ["Overdue", "Due today", "Upcoming"],
  );
});
