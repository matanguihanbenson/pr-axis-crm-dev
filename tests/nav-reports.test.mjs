import { test } from "bun:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { buildNav, getModule, planModuleIds, routeIsDisabled } from "@/lib/modules";

test("Reports sits in the sidebar under reporting and follows module rules", () => {
  assert.equal(existsSync("app/(client)/reports/page.tsx"), true, "the /reports route exists");
  const reporting = getModule("reporting");
  const route = reporting.routes.find((candidate) => candidate.href === "/reports");
  assert.ok(route, "reporting owns the Reports route");
  assert.equal(route.label, "Reports");
  assert.equal(route.icon, "reports");
  assert.equal(route.featureId, undefined, "Reports follows the reporting module, not a feature");

  const features = ["core_crm:dashboard"];
  const on = buildNav(["core_crm", "reporting"], features);
  const reports = on.filter((candidate) => candidate.href === "/reports");
  assert.equal(reports.length, 1, "Reports appears once");
  assert.equal(reports[0].label, "Reports");
  const reportsAt = on.findIndex((candidate) => candidate.href === "/reports");
  assert.ok(
    reportsAt > on.findIndex((candidate) => candidate.href === "/dashboard"),
    "Reports sits after Dashboard",
  );
  assert.ok(
    reportsAt < on.findIndex((candidate) => candidate.href === "/settings"),
    "Reports sits above Settings, in its own place",
  );
  assert.equal(routeIsDisabled("/reports", ["core_crm", "reporting"], features), false);

  const off = buildNav(["core_crm"], features);
  assert.equal(off.some((candidate) => candidate.href === "/reports"), false);
  assert.equal(routeIsDisabled("/reports", ["core_crm"], features), true);
  assert.ok(planModuleIds().includes("reporting"), "reporting stays in the plan defaults");
});
