import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildPlanUsageModel } from "@/lib/plan-usage";
import { PlanUsageCard } from "@/components/client/PlanUsageCard";

const MB = 1024 * 1024;

const PLAN_LIMITS = {
  starter: {
    businesses: 1,
    staff_seats: 1,
    contacts: 200,
    invoices_month: 5,
    find_searches_day: 3,
    find_search_rows: 10,
    custom_fields: 5,
    files_mb: 100,
    emails_month: 300,
  },
  crm_system: {
    businesses: 3,
    staff_seats: 3,
    contacts: 5000,
    invoices_month: "unlimited",
    find_searches_day: 20,
    find_search_rows: 50,
    custom_fields: 20,
    files_mb: 500,
    emails_month: 2000,
  },
  full_automate: {
    businesses: 10,
    staff_seats: 10,
    contacts: 50000,
    invoices_month: "unlimited",
    find_searches_day: 40,
    find_search_rows: 50,
    custom_fields: 20,
    files_mb: 1024,
    emails_month: 5000,
  },
};

const FEATURES = {
  email_branding: true,
  invoice_pdf_attachment: true,
  automations: true,
  store: true,
};

function planDefinition(plan) {
  return { limits: PLAN_LIMITS[plan], features: FEATURES };
}

function catalog(priceCents = 4900) {
  return {
    slotOnceCents: 2500,
    slotMonthlyCents: 1500,
    slotOncePhpCentavos: 145000,
    slotMonthlyPhpCentavos: 85000,
    plans: {
      starter: { limit: 1, staffLimit: 1, priceCents: 0, pricePhpCentavos: 0 },
      crm_system: { limit: 3, staffLimit: 3, priceCents: 1900, pricePhpCentavos: 109900 },
      full_automate: { limit: 10, staffLimit: 10, priceCents, pricePhpCentavos: 279900 },
    },
  };
}

function state(plan = "crm_system", usage = {}) {
  return {
    plan,
    limits: PLAN_LIMITS[plan],
    features: FEATURES,
    plans: {
      starter: planDefinition("starter"),
      crm_system: planDefinition("crm_system"),
      full_automate: planDefinition("full_automate"),
    },
    usage: {
      businesses: 0,
      business_slots: 0,
      staff_seats: 0,
      contacts: 0,
      invoices_month: 0,
      find_searches_day: 0,
      custom_fields: { person: 0, deal: 0, company: 0 },
      files_bytes: 0,
      emails_month: 0,
      ...usage,
    },
  };
}

test("the usage card lists all eight allowances in order with used of allowed wording", () => {
  const model = buildPlanUsageModel(
    state("crm_system", {
      businesses: 2,
      staff_seats: 2,
      contacts: 1284,
      custom_fields: { person: 1, deal: 2, company: 0 },
      find_searches_day: 3,
      files_bytes: 4 * MB,
      emails_month: 12,
    }),
    catalog(),
  );

  assert.equal(model.planName, "Growth");
  assert.equal(model.nextPlan, "Next plan: Agency, $49 a month per account.");
  assert.deepEqual(
    model.rows.map((row) => [row.label, row.value]),
    [
      ["Businesses", "2 of 3"],
      ["Team seats", "2 of 3"],
      ["Contacts", "1,284 of 5,000"],
      ["Custom fields", "2 of 20 per record type"],
      ["Invoices a month", "Unlimited"],
      ["Searches a day", "3 of 20"],
      ["Files storage", "4 MB of 500 MB"],
      ["Emails a month", "12 of 2,000"],
    ],
  );
  assert.equal(model.rows.every((row) => row.line === null), true);
});

test("the next plan name and price come from the runtime catalog, never a hard-coded price", () => {
  const starter = state("starter", { contacts: 10 });
  assert.equal(
    buildPlanUsageModel(starter, catalog(5900)).nextPlan,
    "Next plan: Growth, $19 a month per account.",
  );
  const changed = catalog();
  changed.plans.crm_system.priceCents = 2345;
  assert.equal(
    buildPlanUsageModel(starter, changed).nextPlan,
    "Next plan: Growth, $23.45 a month per account.",
  );
  assert.equal(
    buildPlanUsageModel(starter, null).nextPlan,
    "Next plan: Growth. Price is not set.",
  );
  assert.equal(buildPlanUsageModel(state("full_automate"), catalog()).nextPlan, null);

  const usageSource = readFileSync("lib/plan-usage.ts", "utf8");
  const cardSource = readFileSync("components/client/PlanUsageCard.tsx", "utf8");
  assert.doesNotMatch(usageSource, /\$19|\$49|1900|4900/);
  assert.doesNotMatch(cardSource, /\$19|\$49|1900|4900|shadow-/);
  assert.match(usageSource, /dollarsFromCents\(priceCents\)/);
});

test("near-limit and full allowances use the shared PlanLimitLine model", () => {
  const near = buildPlanUsageModel(state("starter", { contacts: 160 }), catalog());
  const nearContacts = near.rows.find((row) => row.key === "contacts");
  assert.equal(nearContacts?.line?.tone, "quiet");
  assert.equal(nearContacts?.line?.text, "160 of 200 contacts used");

  const full = buildPlanUsageModel(state("starter", { contacts: 200 }), catalog());
  const fullContacts = full.rows.find((row) => row.key === "contacts");
  assert.equal(fullContacts?.line?.tone, "full");
  assert.equal(
    fullContacts?.line?.text,
    "You have used all 200 contacts on Starter; upgrade to Growth for 5,000 contacts.",
  );
  assert.equal(fullContacts?.line?.showUpgrade, true);

  const custom = buildPlanUsageModel(
    state("starter", { custom_fields: { person: 0, deal: 4, company: 0 } }),
    catalog(),
  );
  const customRow = custom.rows.find((row) => row.key === "custom_fields");
  assert.equal(customRow?.value, "4 of 5 per record type");
  assert.equal(customRow?.line?.tone, "quiet");
  assert.equal(customRow?.line?.text, "4 of 5 fields for a deal used");

  const under = buildPlanUsageModel(state("starter", { contacts: 10 }), catalog());
  assert.equal(under.rows.find((row) => row.key === "contacts")?.line, null);
});

test("the rendered card shows the plan, rows, unlimited words and upgrade link", () => {
  const html = renderToStaticMarkup(
    createElement(PlanUsageCard, {
      state: state("crm_system", { contacts: 1284, emails_month: 12 }),
      catalog: catalog(),
    }),
  );
  assert.match(html, /What your plan includes/);
  assert.match(html, /Growth plan/);
  assert.match(html, /Next plan: Agency, \$49 a month per account\./);
  assert.match(html, /Contacts/);
  assert.match(html, /1,284 of 5,000/);
  assert.match(html, /Invoices a month/);
  assert.match(html, /Unlimited/);

  const fullHtml = renderToStaticMarkup(
    createElement(PlanUsageCard, {
      state: state("starter", { contacts: 200 }),
      catalog: catalog(),
    }),
  );
  assert.match(fullHtml, /You have used all 200 contacts on Starter/);
  assert.match(fullHtml, /href="\/settings\/plan"/);
  assert.match(fullHtml, />Upgrade</);

  const errorHtml = renderToStaticMarkup(
    createElement(PlanUsageCard, { state: null, catalog: null }),
  );
  assert.match(errorHtml, /What your plan includes/);
  assert.match(errorHtml, /Your plan usage could not be read\./);
});

test("the card sits above the plan link and the switcher opens the Money tab", () => {
  const settings = readFileSync("app/(client)/settings/page.tsx", "utf8");
  const usageAt = settings.indexOf("<PlanUsageCard");
  const planAt = settings.indexOf('title="Plan"');
  assert.ok(usageAt >= 0 && planAt >= 0 && usageAt < planAt, "usage card is above the plan card");
  assert.match(settings, /href="\/settings\/plan"/);
  assert.match(settings, /PLAN_LABEL\[tenant\.plan\]/);

  const switcher = readFileSync("components/client/BusinessSwitcher.tsx", "utf8");
  assert.match(switcher, /Plan and payment/);
  assert.match(switcher, /router\.push\("\/settings\?tab=money"\)/);
  assert.doesNotMatch(switcher, /router\.push\("\/settings\/plan"\)/);

  const planPage = readFileSync("app/(client)/settings/plan/page.tsx", "utf8");
  assert.match(planPage, /PlanPaymentPanel/);
});
