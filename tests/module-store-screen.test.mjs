import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ModuleStoreView } from "@/components/client/ModuleStoreView";
import { buildModuleStoreItems, MODULE_STORE_PAGE } from "@/lib/module-store";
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
      ["payment_link", "bought", "Bought", "$24 once", "No peso price is set."],
      ["extra_pipeline", "available", "Available", "$19 once", "No peso price is set."],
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
    available[1]?.benefit,
    "Lets different kinds of work move through their own pipeline boards.",
  );

  const included = buildModuleStoreItems({
    products: [products[0], products[1]],
    ownedCodes: [],
    includedCodes: ["payment_link"],
    planRefusal: null,
    paymentMethodLine: null,
  });
  assert.equal(included[0]?.state, "in_plan");
  assert.equal(included[0]?.statusLabel, "In your plan");
  assert.equal(included[0]?.statusTone, "ok");

  const boughtAndIncluded = buildModuleStoreItems({
    products: [products[0]],
    ownedCodes: ["payment_link"],
    includedCodes: ["payment_link"],
    planRefusal: null,
    paymentMethodLine: null,
  });
  assert.equal(boughtAndIncluded[0]?.state, "bought", "a bought module stays Bought");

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

test("the store view renders In your plan, Bought, Available with Buy, unavailable reason, prices and the top line", () => {
  const items = buildModuleStoreItems({
    products: [
      products[0],
      {
        ...products[1],
        priceOncePhpCentavos: 108000,
      },
      {
        ...products[1],
        code: "included_module",
        name: "Included module",
      },
      {
        ...products[1],
        code: "paused_module",
        name: "Paused module",
        active: false,
      },
    ],
    ownedCodes: ["payment_link"],
    includedCodes: ["included_module"],
    planRefusal: null,
    paymentMethodLine: null,
  });
  const html = renderToStaticMarkup(
    createElement(ModuleStoreView, {
      items,
      error: null,
      pendingCode: null,
      onBuy: () => {},
    }),
  );
  assert.match(
    html,
    /Modules are bought once for the whole account and stay even if the plan changes\. AI and SMS are never one-time\./,
  );
  assert.match(html, /Payment links/);
  assert.match(html, /Lets a customer pay a quote or invoice online from a link\./);
  assert.match(html, /What you get/);
  assert.match(html, /A pay online link for quotes and invoices\./);
  assert.match(html, /Bought once and kept for good\./);
  assert.match(html, /Stays yours after a plan downgrade\./);
  assert.match(html, /Bought<\/span>/);
  assert.match(html, /bg-\[var\(--color-info\)\]/);
  assert.doesNotMatch(html, /Owned/);
  assert.match(html, /Included module/);
  assert.match(html, /In your plan/);
  assert.match(html, /Included in your plan\./);
  assert.match(html, /bg-ok/);
  assert.match(html, /Additional pipelines/);
  assert.match(html, /What you get/);
  assert.match(html, /Up to five more boards, six in total\. Contacts and history stay shared\./);
  assert.match(html, /One-time price/);
  assert.match(html, /\$19 once/);
  assert.match(html, /₱1,080 once/);
  assert.match(html, /Available<\/span>/);
  assert.match(html, /bg-muted/);
  assert.match(html, />Buy</);
  assert.match(html, /Paused module/);
  assert.match(html, new RegExp(MODULE_STORE_COPY.notSellable));

  const pendingHtml = renderToStaticMarkup(
    createElement(ModuleStoreView, {
      items,
      error: null,
      pendingCode: "extra_pipeline",
      onBuy: () => {},
    }),
  );
  assert.match(pendingHtml, /Buying the module\.\.\./);
  assert.doesNotMatch(pendingHtml, />Buy</, "only the waiting button changes its label");

  const starter = buildModuleStoreItems({
    products: [products[1]],
    ownedCodes: [],
    planRefusal: "Store buying is not included in Starter; upgrade to Growth to use it.",
    paymentMethodLine: null,
  });
  const starterHtml = renderToStaticMarkup(
    createElement(ModuleStoreView, {
      items: starter,
      error: null,
      pendingCode: null,
      onBuy: () => {},
    }),
  );
  assert.match(starterHtml, /Not available on Starter/);
  assert.doesNotMatch(starterHtml, /Store buying is not included in Starter/);
  assert.doesNotMatch(starterHtml, />Buy</);

  const unavailable = buildModuleStoreItems({
    products: [products[1]],
    ownedCodes: [],
    planRefusal: null,
    paymentMethodLine: "That payment method is not available. Choose another one.",
  });
  const unavailableHtml = renderToStaticMarkup(
    createElement(ModuleStoreView, {
      items: unavailable,
      error: null,
      pendingCode: null,
      onBuy: () => {},
    }),
  );
  assert.match(unavailableHtml, /That payment method is not available\. Choose another one\./);
  assert.doesNotMatch(unavailableHtml, />Buy</);

  const ownedOnly = renderToStaticMarkup(
    createElement(ModuleStoreView, {
      items: items.filter((item) => item.code === "payment_link"),
      error: null,
      pendingCode: null,
      onBuy: () => {},
    }),
  );
  assert.match(ownedOnly, /Bought<\/span>/);
  assert.doesNotMatch(ownedOnly, />Buy</, "a bought module has no button");
  assert.doesNotMatch(ownedOnly, /Owned/);
});

test("the store view shows a plain empty state when there are no modules", () => {
  const html = renderToStaticMarkup(
    createElement(ModuleStoreView, {
      items: [],
      error: null,
      pendingCode: null,
      onBuy: () => {},
    }),
  );
  assert.match(html, /No modules to show/);
  assert.match(html, /There are no one-time modules for sale right now\./);
  assert.match(
    html,
    /Modules are bought once for the whole account and stay even if the plan changes\. AI and SMS are never one-time\./,
  );
  assert.doesNotMatch(html, />Buy</);
});

test("the buy click confirms the module and price, calls purchaseModule, shows the loading toast and refreshes on success", () => {
  const component = readFileSync("components/client/ModuleStore.tsx", "utf8");
  const page = readFileSync("app/(client)/settings/store/page.tsx", "utf8");
  const settings = readFileSync("app/(client)/settings/page.tsx", "utf8");
  const modules = readFileSync("lib/modules.ts", "utf8");

  assert.match(component, /import \{ purchaseModule \} from "@\/app\/\(client\)\/settings\/store\/actions"/);
  assert.match(component, /<ConfirmDialog/);
  assert.match(component, /MODULE_STORE_PAGE\.confirmTitle\(confirm\.name\)/);
  assert.match(component, /MODULE_STORE_PAGE\.confirmBody\(confirm\.name, confirm\.priceUsd \?\? ""\)/);
  assert.match(component, /MODULE_STORE_PAGE\.confirmAction/);
  assert.match(component, /await purchaseModule\(item\.code, "once"\)/);
  assert.match(component, /type: "loading"/);
  assert.match(component, /title: MODULE_STORE_PAGE\.loading/);
  assert.match(component, /LOADING_TOAST_DELAY_MS/);
  assert.match(component, /payTab\.close\(\)/);
  assert.match(component, /payTab\.location\.href = result\.checkoutUrl/);
  assert.match(component, /toast\.success\(MODULE_STORE_PAGE\.started, MODULE_STORE_PAGE\.startedDetail\)/);
  assert.match(component, /toast\.error\(MODULE_STORE_PAGE\.notSaved, message\)/);
  assert.match(component, /router\.refresh\(\)/);
  assert.match(component, /document\.visibilityState === "visible"\) router\.refresh\(\)/);
  assert.match(component, /setPendingCode\(null\)/);

  assert.match(page, /readModuleProducts\(\)/);
  assert.match(page, /readModuleEntitlements\(tenant\.id\)/);
  assert.match(page, /planFeatureRefusal\(supabase, tenant\.id, "store"\)/);
  assert.match(page, /readPaymentMethodViews\(\)/);
  assert.match(page, /planModuleIds\(\)/);
  assert.match(page, /if \(session\.data\.role !== "client_admin"\) notFound\(\);/);
  assert.match(page, /<ModuleStore items=\{items\} \/>/);

  assert.match(settings, /href="\/settings\/store"/);
  assert.match(settings, /MODULE_STORE_PAGE\.open/);
  assert.match(modules, /href: "\/settings\/store", label: "Module store", icon: "store", ownerOnly: true/);
  const nav = buildNav(["core_crm"]);
  assert.equal(nav.find((route) => route.href === "/settings/store")?.label, "Module store");
  assert.equal(nav.find((route) => route.href === "/settings/store")?.ownerOnly, true);

  const guides = readFileSync("lib/guides-content.ts", "utf8");
  const start = guides.indexOf('slug: "module-store"');
  assert.ok(start > 0);
  const article = guides.slice(start, guides.indexOf('slug: "support"', start));
  assert.match(article, /Open \*\*Module store\*\*/);
  assert.match(article, /In your plan/);
  assert.match(article, /Bought/);
  assert.match(article, /Available/);
  assert.match(article, /Not available on Starter/);
  assert.doesNotMatch(article, /\*\*Owned\*\*/);
  assert.match(article, /Continue to payment/);
  assert.match(article, /Buying the module\.\.\./);
  assert.match(article, /Checkout opened/);
  assert.match(article, /\/settings\/store/);
  assert.equal(MODULE_STORE_PAGE.title, "Module store");
  assert.equal(MODULE_STORE_PAGE.loading, "Buying the module...");
});
