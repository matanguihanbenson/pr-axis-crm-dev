import { test } from "bun:test";
import assert from "node:assert/strict";

const { taskHistoryDescription } = await import("@/components/client/tasks/TaskHistory");

test("assignment history names both sides of an owner change", () => {
  assert.equal(
    taskHistoryDescription({
      kind: "assigned",
      owner_label: "Riv",
      previous_owner_label: "Benson",
      changes: {},
    }),
    "Changed owner from Benson to Riv.",
  );
});

test("edited history lists changed fields without retaining note contents", () => {
  const summary = taskHistoryDescription({
    kind: "edited",
    owner_label: null,
    previous_owner_label: null,
    changes: { title: ["Old", "New"], note: true },
  });
  assert.equal(summary, "Changed title, notes.");
  assert.equal(summary.includes("Old"), false);
  assert.equal(summary.includes("New"), false);
});

test("completion and reopen are distinct history events", () => {
  const common = { owner_label: null, previous_owner_label: null, changes: {} };
  assert.equal(taskHistoryDescription({ ...common, kind: "completed" }), "Moved the task to Completed.");
  assert.equal(taskHistoryDescription({ ...common, kind: "reopened" }), "Returned the task to Open.");
});
