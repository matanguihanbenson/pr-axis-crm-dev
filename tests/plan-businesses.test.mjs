import { beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  buildPlanBusinessContext,
  PLAN_BUSINESS_COPY,
} from "@/lib/plan-businesses";

const realNavigation = await import("next/navigation");
const realCache = await import("next/cache");
const realSwitchOverlay = await import("@/components/client/SwitchOverlay");

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ ...realCache }));
mock.module("next/navigation", () => ({
  ...realNavigation,
  useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }),
}));
mock.module("@/components/shared/useToast", () => ({
  useToast: () => ({
    show: () => "toast-id",
    dismiss: () => {},
    error: () => {},
    success: () => {},
  }),
}));
mock.module("@/components/client/SwitchOverlay", () => ({
  ...realSwitchOverlay,
  useSwitchOverlay: () => ({ show: () => {}, finish: () => {}, hide: () => {} }),
}));

let PlanBusinessCard;

beforeAll(async () => {
  ({ PlanBusinessCard } = await import("@/components/client/PlanBusinessCard"));
});

const northline = {
  tenantId: "11111111-1111-4111-8111-111111111111",
  businessName: "Northline Plumbing",
  role: "client_admin",
  isActive: true,
  logoUrl: null,
};
const kape = {
  tenantId: "22222222-2222-4222-8222-222222222222",
  businessName: "Kape Corner",
  role: "client_admin",
  isActive: false,
  logoUrl: null,
};
const staffAt = {
  tenantId: "33333333-3333-4333-8333-333333333333",
  businessName: "Other Trade",
  role: "client_user",
  isActive: false,
  logoUrl: null,
};

function ownerInput(overrides = {}) {
  return {
    role: "client_admin",
    activeTenantId: northline.tenantId,
    activeBusinessName: northline.businessName,
    currentPlan: "full_automate",
    businesses: [northline, kape, staffAt],
    plans: { [northline.tenantId]: "full_automate", [kape.tenantId]: "crm_system" },
    ...overrides,
  };
}

test("the owner's plan heading names the active plan and business, with every owned business row", () => {
  const context = buildPlanBusinessContext(ownerInput());
  assert.ok(context);
  assert.equal(context.heading, "Agency for Northline Plumbing");
  assert.deepEqual(
    context.rows.map((row) => ({
      businessName: row.businessName,
      planLabel: row.planLabel,
      isActive: row.isActive,
    })),
    [
      { businessName: "Northline Plumbing", planLabel: "Agency", isActive: true },
      { businessName: "Kape Corner", planLabel: "Growth", isActive: false },
    ],
  );
  assert.equal(
    context.rule,
    "Each business has its own plan and its own business count, and the bill adds them up.",
  );
  assert.doesNotMatch(context.rule, /[$₱]|\bPHP\b|\bUSD\b|\d/);
});

test("staff and a person with one business get no business context block", () => {
  assert.equal(buildPlanBusinessContext(ownerInput({ role: "client_user" })), null);
  assert.equal(buildPlanBusinessContext(ownerInput({ role: "praxis_admin" })), null);
  assert.equal(
    buildPlanBusinessContext(
      ownerInput({ businesses: [northline, staffAt], plans: { [northline.tenantId]: "full_automate" } }),
    ),
    null,
    "a single owned business plus a staff membership stays unchanged",
  );
  assert.equal(
    buildPlanBusinessContext(
      ownerInput({
        businesses: [northline],
        plans: { [northline.tenantId]: "full_automate" },
      }),
    ),
    null,
    "one business is unchanged",
  );
});

test("the rendered card shows the name on the card, the plain rows, the current marker and the rule", () => {
  const context = buildPlanBusinessContext(ownerInput());
  const html = renderToStaticMarkup(createElement(PlanBusinessCard, { context }));
  assert.match(html, /<h2[^>]*>Agency for Northline Plumbing<\/h2>/);
  assert.match(html, /Northline Plumbing, Agency, you are in this business now/);
  assert.match(html, /Kape Corner, Growth, switch to it/);
  assert.match(html, /href="\/choose-business"/);
  assert.match(html, /aria-current="true"/);
  assert.match(
    html,
    /Each business has its own plan and its own business count, and the bill adds them up\./,
  );
  assert.match(html, /min-h-11/);
  assert.match(html, /touch-target/);
  assert.doesNotMatch(html, /Other Trade/);
  assert.doesNotMatch(html, /\$|₱|\bPHP\b|\bUSD\b/);
});

test("row switches use the existing business switcher action and refresh the same screen", () => {
  const card = readFileSync("components/client/PlanBusinessCard.tsx", "utf8");
  assert.match(card, /switchTenantAction\(business\.tenantId\)/);
  assert.match(card, /router\.refresh\(\)/);
  assert.match(card, /href="\/choose-business"/);
  assert.equal(PLAN_BUSINESS_COPY.switchTo, "switch to it");

  const planPage = readFileSync("app/(client)/settings/plan/page.tsx", "utf8");
  assert.match(planPage, /if \(session\.data\.role !== "client_admin"\) notFound\(\);/);
  assert.match(planPage, /buildPlanBusinessContext\(/);
  assert.match(planPage, /\{businessContext \? \(/);
  assert.match(planPage, /<PlanBusinessCard context=\{businessContext\} \/>/);
  assert.match(planPage, /<PlanLiveCard input=\{cardInput\} \/>/);
});

test("the plan page reads plans only for the owner's other businesses, with a written tenant reason", () => {
  const planPage = readFileSync("app/(client)/settings/plan/page.tsx", "utf8");
  assert.match(planPage, /showBusinessContext && admin/);
  assert.match(planPage, /readBusinessPlans\(/);
  assert.match(planPage, /ownedBusinesses\.map\(\(business\) => business\.tenantId\)/);

  const membership = readFileSync("lib/db/membership.ts", "utf8");
  assert.match(membership, /The ids come only from listMyTenants for/);
  assert.match(membership, /admin\.from\("tenants"\)\.select\("id, plan"\)\.in\("id", tenantIds\)/);
});
