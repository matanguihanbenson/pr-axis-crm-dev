import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ModuleDetail,
  ModuleDetailBody,
  ModuleStoreView,
} from "@/components/client/ModuleStoreView";
import {
  ALL_MODULE_STORE_CATEGORIES,
  buildModuleStoreItems,
  filterModuleStoreItems,
  MODULE_STORE_CATEGORY_BY_CODE,
  MODULE_STORE_PAGE,
  moduleStoreCategories,
  splitModuleStoreItems,
} from "@/lib/module-store";
import { MODULE_STORE_COPY } from "@/lib/payments/module-store";
import { buildNav } from "@/lib/modules";

const products = [
  {
    code: "payment_link",
    name: "Payment links",
    description: "Creates a payment link for a quote or invoice so a customer can pay online.",
    priceOnceCents: 2400,
    priceMonthlyCents: 1200,
    neverOneTime: false,
    active: true,
  },
  {
    code: "extra_workflow_pack",
    name: "Extra workflow pack",
    description: "Adds three more automations to your account.",
    priceOnceCents: 3900,
    priceMonthlyCents: 1900,
    neverOneTime: false,
    active: true,
  },
  {
    code: "extra_channel",
    name: "Additional messaging channel",
    description: "Adds WhatsApp or Messenger to instant replies and follow-ups.",
    priceOnceCents: 2900,
    priceMonthlyCents: 1500,
    neverOneTime: false,
    active: true,
  },
  {
    code: "extra_pipeline",
    name: "Additional pipelines",
    description: "Adds up to five more pipeline boards, six in total.",
    priceOnceCents: 1900,
    priceMonthlyCents: 900,
    neverOneTime: false,
    active: true,
  },
  {
    code: "ai",
    name: "AI assistant",
    description: "Uses AI to answer and draft replies for your business.",
    priceOnceCents: null,
    priceMonthlyCents: 2900,
    neverOneTime: true,
    active: true,
  },
];

function storeItems(overrides = {}) {
  return buildModuleStoreItems({
    products: [
      products[0],
      {
        ...products[3],
        priceOncePhpCentavos: 108000,
      },
      products[1],
      {
        ...products[3],
        code: "paused_module",
        name: "Paused module",
        active: false,
      },
    ],
    ownedCodes: ["payment_link"],
    includedCodes: ["extra_workflow_pack"],
    planName: "Growth",
    planRefusal: null,
    paymentMethodLine: null,
    ...overrides,
  });
}

function renderView(props = {}) {
  return renderToStaticMarkup(
    createElement(ModuleStoreView, {
      items: storeItems(),
      error: null,
      pendingCode: null,
      onBuy: () => {},
      ...props,
    }),
  );
}

test("the store model shows in-plan, bought, available and unavailable one-time modules only", () => {
  const available = buildModuleStoreItems({
    products,
    ownedCodes: ["payment_link"],
    planRefusal: null,
    paymentMethodLine: null,
  });
  assert.deepEqual(
    available.map((item) => [item.code, item.state, item.statusLabel, item.priceUsd, item.pricePhp]),
    [
      ["payment_link", "bought", "Owned", "$24 once", "No peso price is set."],
      ["extra_workflow_pack", "available", null, "$39 once", "No peso price is set."],
      ["extra_channel", "available", null, "$29 once", "No peso price is set."],
      ["extra_pipeline", "available", null, "$19 once", "No peso price is set."],
    ],
    "AI is never one-time and stays out of the one-time list",
  );
  assert.equal(
    available[0]?.benefit,
    "Lets a customer pay a quote or invoice online from a link.",
    "a known module gets plain words on what it adds",
  );
  assert.equal(
    available[0]?.gives,
    "A pay online link for quotes and invoices.",
    "a known module gets plain words on what the owner gets",
  );
  assert.equal(
    available[0]?.categoryLabel,
    MODULE_STORE_PAGE.categories.payments,
    "a known module gets its category label",
  );
  assert.equal(available[0]?.category, "payments");
  assert.equal(
    available[1]?.benefit,
    "Lets three more automations run for this business.",
  );
  assert.equal(MODULE_STORE_CATEGORY_BY_CODE.payment_link, "payments");
  assert.equal(MODULE_STORE_CATEGORY_BY_CODE.extra_workflow_pack, "automation");
  assert.equal(MODULE_STORE_CATEGORY_BY_CODE.extra_channel, "messaging");
  assert.equal(MODULE_STORE_CATEGORY_BY_CODE.extra_pipeline, "pipeline");

  const included = buildModuleStoreItems({
    products: [products[0], products[1]],
    ownedCodes: [],
    includedCodes: ["payment_link"],
    planRefusal: null,
    paymentMethodLine: null,
  });
  assert.equal(included[0]?.state, "in_plan");
  assert.equal(included[0]?.statusLabel, "Included in your plan");
  assert.equal(included[0]?.statusTone, "ok");
  assert.equal(included[0]?.includedPlanLine, "Included in your plan.");

  const includedWithPlan = buildModuleStoreItems({
    products: [products[0]],
    ownedCodes: [],
    includedCodes: ["payment_link"],
    planName: "Growth",
    planRefusal: null,
    paymentMethodLine: null,
  });
  assert.equal(includedWithPlan[0]?.includedPlanLine, "Included in the Growth plan.");

  const boughtAndIncluded = buildModuleStoreItems({
    products: [products[0]],
    ownedCodes: ["payment_link"],
    includedCodes: ["payment_link"],
    planName: "Growth",
    planRefusal: null,
    paymentMethodLine: null,
  });
  assert.equal(boughtAndIncluded[0]?.state, "bought", "a bought module stays Owned");
  assert.equal(boughtAndIncluded[0]?.includedPlanLine, "Included in the Growth plan.");

  const starter = buildModuleStoreItems({
    products,
    ownedCodes: [],
    planRefusal: "Store buying is not included in Starter; upgrade to Growth to use it.",
    paymentMethodLine: null,
  });
  assert.equal(starter.some((item) => item.state === "available"), false);
  const starterPipeline = starter.find((item) => item.code === "extra_pipeline");
  assert.equal(starterPipeline?.state, "unavailable");
  assert.equal(starterPipeline?.statusLabel, MODULE_STORE_PAGE.notAvailableStarter);
  assert.equal(starterPipeline?.statusTone, null);
  assert.equal(
    starterPipeline?.reason,
    "Store buying is not included in Starter; upgrade to Growth to use it.",
  );

  const monthlyOnly = buildModuleStoreItems({
    products: [
      {
        ...products[1],
        priceOnceCents: null,
        priceMonthlyCents: 900,
      },
    ],
    ownedCodes: [],
    planRefusal: null,
    paymentMethodLine: null,
  });
  assert.equal(monthlyOnly[0]?.state, "unavailable");
  assert.equal(monthlyOnly[0]?.statusLabel, null);
  assert.equal(monthlyOnly[0]?.reason, MODULE_STORE_COPY.monthlyOnly);
});

test("the sections split by state and the search and category filters work", () => {
  const items = storeItems();
  const split = splitModuleStoreItems(items);
  assert.deepEqual(
    split.owned.map((item) => [item.code, item.state]),
    [
      ["payment_link", "bought"],
      ["extra_workflow_pack", "in_plan"],
    ],
  );
  assert.deepEqual(
    split.available.map((item) => [item.code, item.state]),
    [
      ["extra_pipeline", "available"],
      ["paused_module", "unavailable"],
    ],
  );

  assert.deepEqual(moduleStoreCategories(items), [
    "payments",
    "pipeline",
    "automation",
    "more",
  ]);

  const bySearch = filterModuleStoreItems(items, {
    search: "payment links",
    category: ALL_MODULE_STORE_CATEGORIES,
  });
  assert.deepEqual(bySearch.map((item) => item.code), ["payment_link"]);

  const byBenefit = filterModuleStoreItems(items, {
    search: "automations",
    category: ALL_MODULE_STORE_CATEGORIES,
  });
  assert.deepEqual(byBenefit.map((item) => item.code), ["extra_workflow_pack"]);

  const byCategory = filterModuleStoreItems(items, {
    search: "",
    category: "pipeline",
  });
  assert.deepEqual(byCategory.map((item) => item.code), ["extra_pipeline"]);

  const none = filterModuleStoreItems(items, {
    search: "no such module",
    category: ALL_MODULE_STORE_CATEGORIES,
  });
  assert.deepEqual(none, []);
});

test("the store view renders the header, sections, cards, badges and prices", () => {
  const html = renderView();

  assert.match(html, /<h2[^>]*>Module store<\/h2>/);
  assert.match(
    html,
    /Modules are bought once for the whole account and stay even if the plan changes\. AI and SMS are never one-time\./,
  );
  assert.match(html, /Search modules/);
  assert.match(html, /aria-label="Module categories"/);
  assert.match(html, /role="tab"[^>]*>All</);
  assert.match(html, /role="tab"[^>]*>Payments</);
  assert.match(html, /role="tab"[^>]*>Automations</);
  assert.match(html, /role="tab"[^>]*>Pipeline</);
  assert.match(html, /role="tab"[^>]*>More modules</);

  assert.match(html, /In your plan or owned/);
  assert.match(html, /Available to buy/);
  assert.match(html, /A bought module stays after a plan change\./);
  assert.match(html, /2 modules/);
  assert.ok(
    html.indexOf("In your plan or owned") < html.indexOf("Available to buy"),
    "the in-plan and owned section comes first",
  );
  assert.ok(
    html.indexOf("Payment links") < html.indexOf("Available to buy"),
    "owned modules sit in the first section",
  );
  assert.ok(
    html.indexOf("Additional pipelines") > html.indexOf("Available to buy"),
    "modules for sale sit in the second section",
  );

  assert.match(html, /Owned/);
  assert.match(html, /Included in your plan/);
  assert.match(html, /Payment links/);
  assert.match(html, /Lets a customer pay a quote or invoice online from a link\./);
  assert.match(html, /Payments/);
  assert.match(html, /Extra workflow pack/);
  assert.match(html, /Lets three more automations run for this business\./);
  assert.match(html, /Automations/);
  assert.match(html, /Additional pipelines/);
  assert.match(html, /\$19 once/);
  assert.match(html, /₱1,080 once/);
  assert.match(html, /Paused module/);
  assert.match(html, new RegExp(MODULE_STORE_COPY.notSellable));

  assert.match(html, /bg-accent\/15/);
  assert.match(html, /text-accent/);
  assert.match(html, /Buy once/);
  assert.equal((html.match(/Buy once/g) ?? []).length, 1, "only the available module has a buy press");

  const ownedOnly = renderView({
    items: storeItems().filter((item) => item.state === "in_plan" || item.state === "bought"),
  });
  assert.match(ownedOnly, /Owned/);
  assert.match(ownedOnly, /Included in your plan/);
  assert.doesNotMatch(ownedOnly, /Buy once/, "an owned module has no buy press");
  assert.doesNotMatch(ownedOnly, /Available to buy/);

  const starter = renderView({
    items: buildModuleStoreItems({
      products: [products[3]],
      ownedCodes: [],
      planRefusal: "Store buying is not included in Starter; upgrade to Growth to use it.",
      paymentMethodLine: null,
    }),
  });
  assert.match(starter, /Not available on Starter/);
  assert.match(starter, /Available to buy/);
  assert.doesNotMatch(starter, /Store buying is not included in Starter/);
  assert.doesNotMatch(starter, /Buy once/);

  const unavailable = renderView({
    items: buildModuleStoreItems({
      products: [products[3]],
      ownedCodes: [],
      planRefusal: null,
      paymentMethodLine: "That payment method is not available. Choose another one.",
    }),
  });
  assert.match(unavailable, /That payment method is not available\. Choose another one\./);
  assert.doesNotMatch(unavailable, /Buy once/);
});

test("search and category filter the grid, hide empty sections and show the clear empty state", () => {
  const filteredSearch = renderView({ initialSearch: "payment links" });
  assert.match(filteredSearch, /Payment links/);
  assert.doesNotMatch(filteredSearch, /Additional pipelines/);
  assert.match(filteredSearch, /In your plan or owned/);
  assert.doesNotMatch(filteredSearch, /Available to buy/, "the empty section is hidden");

  const filteredCategory = renderView({ initialCategory: "pipeline" });
  assert.match(filteredCategory, /Additional pipelines/);
  assert.doesNotMatch(filteredCategory, /Payment links/);
  assert.doesNotMatch(filteredCategory, /In your plan or owned/);
  assert.match(filteredCategory, /Available to buy/);

  const emptySearch = renderView({ initialSearch: "no such module" });
  assert.match(emptySearch, /No modules match your search\./);
  assert.match(emptySearch, /Try another search or choose All\./);
  assert.match(emptySearch, /Clear search and category/);
  assert.doesNotMatch(emptySearch, /In your plan or owned/);
  assert.doesNotMatch(emptySearch, /Available to buy/);
  assert.doesNotMatch(emptySearch, /Buy once/);
});

test("the detail view shows the module fields and keeps the buy pending state", () => {
  const items = storeItems();
  const available = items.find((item) => item.code === "extra_pipeline");
  assert.ok(available);
  const detailHtml = renderToStaticMarkup(
    createElement(ModuleDetail, {
      item: available,
      pendingCode: null,
      onBuy: () => {},
      onClose: () => {},
    }),
  );
  assert.match(detailHtml, /Additional pipelines/);
  assert.match(detailHtml, /Pipeline/);
  assert.match(detailHtml, /Lets different kinds of work move through their own pipeline boards\./);
  assert.match(detailHtml, /What you get/);
  assert.match(detailHtml, /Up to five more boards, six in total\. Contacts and history stay shared\./);
  assert.match(detailHtml, /One-time price/);
  assert.match(detailHtml, /\$19 once/);
  assert.match(detailHtml, /₱1,080 once/);
  assert.match(detailHtml, /Stays yours after a plan downgrade\./);
  assert.match(detailHtml, /Buy once/);
  assert.doesNotMatch(detailHtml, /Included in the Growth plan\./);

  const pendingHtml = renderToStaticMarkup(
    createElement(ModuleDetail, {
      item: available,
      pendingCode: "extra_pipeline",
      onBuy: () => {},
      onClose: () => {},
    }),
  );
  assert.match(pendingHtml, /Buying the module\.\.\./);
  assert.doesNotMatch(pendingHtml, /Buy once/);

  const included = items.find((item) => item.code === "extra_workflow_pack");
  assert.ok(included);
  const includedHtml = renderToStaticMarkup(
    createElement(ModuleDetail, {
      item: included,
      pendingCode: null,
      onBuy: () => {},
      onClose: () => {},
    }),
  );
  assert.match(includedHtml, /Extra workflow pack/);
  assert.match(includedHtml, /Automations/);
  assert.match(includedHtml, /Included in the Growth plan\./);
  assert.match(includedHtml, /What you get/);
  assert.match(includedHtml, /Three extra automations on this account\./);
  assert.match(includedHtml, /\$39 once/);
  assert.doesNotMatch(includedHtml, /Buy once/);
  const includedBody = renderToStaticMarkup(createElement(ModuleDetailBody, { item: included }));
  assert.match(includedBody, /Included in the Growth plan\./);

  const owned = items.find((item) => item.code === "payment_link");
  assert.ok(owned);
  const ownedHtml = renderToStaticMarkup(
    createElement(ModuleDetail, {
      item: owned,
      pendingCode: null,
      onBuy: () => {},
      onClose: () => {},
    }),
  );
  assert.match(ownedHtml, /Payment links/);
  assert.match(ownedHtml, /Payments/);
  assert.match(ownedHtml, /Bought once and kept for good\./);
  assert.match(ownedHtml, /Stays yours after a plan downgrade\./);
  assert.doesNotMatch(ownedHtml, /Buy once/);
});

test("the store view shows the buy pending state and the plain rollback line", () => {
  const pendingHtml = renderView({ pendingCode: "extra_pipeline" });
  assert.match(pendingHtml, /Buying the module\.\.\./);
  assert.doesNotMatch(pendingHtml, /Buy once/);

  const rolledBack = renderView({
    error: MODULE_STORE_PAGE.unknownError,
    pendingCode: null,
  });
  assert.match(rolledBack, /role="alert"/);
  assert.match(rolledBack, /The payment could not be started\. Nothing was charged\. Try again\./);
  assert.match(rolledBack, /Buy once/);
  assert.doesNotMatch(rolledBack, /Buying the module\.\.\./);
});

test("the store view shows a plain empty state when there are no modules", () => {
  const html = renderView({ items: [] });
  assert.match(html, /No modules to show/);
  assert.match(html, /There are no one-time modules for sale right now\./);
  assert.match(
    html,
    /Modules are bought once for the whole account and stay even if the plan changes\. AI and SMS are never one-time\./,
  );
  assert.doesNotMatch(html, /Buy once/);
});

test("the buy click confirms the module and price, calls purchaseModule, shows the loading toast and refreshes on success", () => {
  const component = readFileSync("components/client/ModuleStore.tsx", "utf8");
  const page = readFileSync("app/(client)/settings/store/page.tsx", "utf8");
  const settings = readFileSync("app/(client)/settings/page.tsx", "utf8");
  const modules = readFileSync("lib/modules.ts", "utf8");
  const view = readFileSync("components/client/ModuleStoreView.tsx", "utf8");

  assert.match(component, /import \{ purchaseModule \} from "@\/app\/\(client\)\/settings\/store\/actions"/);
  assert.match(component, /<ConfirmDialog/);
  assert.match(component, /MODULE_STORE_PAGE\.confirmTitle\(confirm\.name\)/);
  assert.match(component, /MODULE_STORE_PAGE\.confirmBody\(confirm\.name, confirm\.priceUsd \?\? ""\)/);
  assert.match(component, /MODULE_STORE_PAGE\.confirmAction/);
  assert.match(component, /setPendingCode\(item\.code\)/);
  assert.ok(
    component.indexOf("setPendingCode(item.code)") < component.indexOf("await purchaseModule(item.code, \"once\")"),
    "the pending state appears before the server call",
  );
  assert.match(component, /await purchaseModule\(item\.code, "once"\)/);
  assert.match(component, /type: "loading"/);
  assert.match(component, /title: MODULE_STORE_PAGE\.loading/);
  assert.match(component, /LOADING_TOAST_DELAY_MS/);
  assert.match(component, /payTab\.close\(\)/);
  assert.match(component, /payTab\.location\.href = result\.checkoutUrl/);
  assert.match(component, /toast\.success\(MODULE_STORE_PAGE\.started, MODULE_STORE_PAGE\.startedDetail\)/);
  assert.match(component, /setError\(message\)/);
  assert.match(component, /toast\.error\(MODULE_STORE_PAGE\.notSaved, message\)/);
  assert.match(component, /router\.refresh\(\)/);
  assert.match(component, /document\.visibilityState === "visible"\) router\.refresh\(\)/);
  assert.match(component, /finally \{[\s\S]*setPendingCode\(null\)/);

  assert.match(page, /readModuleProducts\(\)/);
  assert.match(page, /readModuleEntitlements\(tenant\.id\)/);
  assert.match(page, /planFeatureRefusal\(supabase, tenant\.id, "store"\)/);
  assert.match(page, /readPaymentMethodViews\(\)/);
  assert.match(page, /planModuleIds\(\)/);
  assert.match(page, /planName: PLAN_LABEL\[tenant\.plan\]/);
  assert.match(page, /if \(session\.data\.role !== "client_admin"\) notFound\(\);/);
  assert.match(page, /<ModuleStore items=\{items\} \/>/);

  assert.match(settings, /href="\/settings\/store"/);
  assert.match(settings, /MODULE_STORE_PAGE\.open/);
  assert.match(modules, /href: "\/settings\/store", label: "Module store", icon: "store", ownerOnly: true/);
  const nav = buildNav(["core_crm"]);
  assert.equal(nav.find((route) => route.href === "/settings/store")?.label, "Module store");
  assert.equal(nav.find((route) => route.href === "/settings/store")?.ownerOnly, true);

  assert.match(view, /role="tablist"/);
  assert.match(view, /aria-selected=\{category === tab\.value\}/);
  assert.match(view, /filterModuleStoreItems\(items, \{ search, category \}\)/);
  assert.match(view, /splitModuleStoreItems\(visibleItems\)/);
  assert.match(view, /onChange=\{setSearch\}/);
  assert.match(view, /setSelectedCode\(null\)/);

  const guides = readFileSync("lib/guides-content.ts", "utf8");
  const start = guides.indexOf('slug: "module-store"');
  assert.ok(start > 0);
  const article = guides.slice(start, guides.indexOf('slug: "support"', start));
  assert.match(article, /Open \*\*Module store\*\*/);
  assert.match(article, /Search modules/);
  assert.match(article, /In your plan or owned/);
  assert.match(article, /Owned/);
  assert.match(article, /Available to buy/);
  assert.match(article, /Buy once/);
  assert.match(article, /What you get/);
  assert.match(article, /Continue to payment/);
  assert.match(article, /Buying the module\.\.\./);
  assert.match(article, /Checkout opened/);
  assert.match(article, /\/settings\/store/);
  assert.equal(MODULE_STORE_PAGE.title, "Module store");
  assert.equal(MODULE_STORE_PAGE.loading, "Buying the module...");
});
