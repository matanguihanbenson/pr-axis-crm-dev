import { test } from "bun:test";
import assert from "node:assert/strict";
import { planCompactLabel, planPanelLabel } from "@/lib/plans";

test("the account plan label names the current plan and a pending change", () => {
  assert.deepEqual(planPanelLabel("starter"), { label: "Starter plan", scheduled: null });
  assert.deepEqual(planPanelLabel("crm_system"), { label: "Growth plan", scheduled: null });
  assert.deepEqual(planPanelLabel("full_automate"), { label: "Agency plan", scheduled: null });
  assert.deepEqual(
    planPanelLabel("crm_system", "starter", "2027-01-16T00:00:00.000Z", "Asia/Manila"),
    { label: "Growth plan", scheduled: "Starter from 16 January" },
  );
  assert.equal(planPanelLabel("unknown"), null);
  assert.deepEqual(
    planPanelLabel("starter", "crm_system", "not-a-date", "UTC"),
    { label: "Starter plan", scheduled: null },
  );
  assert.deepEqual(
    planPanelLabel("starter", "starter", "2027-01-16T00:00:00.000Z", "UTC"),
    { label: "Starter plan", scheduled: null },
  );
});

test("the sidebar subtext prefers a pending change and falls back to the current plan", () => {
  assert.equal(planCompactLabel({ label: "Growth plan", scheduled: null }), "Growth plan");
  assert.equal(
    planCompactLabel({ label: "Growth plan", scheduled: "Starter from 16 January" }),
    "Starter from 16 January",
  );
  assert.equal(planCompactLabel(null), null);
});
