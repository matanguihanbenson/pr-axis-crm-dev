import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  clampSearchIndex,
  filterSearchCommands,
  searchActionCommands,
  searchPageCommands,
  searchPaletteKey,
} from "@/lib/search-commands";
import {
  RECORD_SEARCH_AMOUNT_SCAN_LIMIT,
  RECORD_SEARCH_INVOICE_MATCH_LIMIT,
  recordAmountMatches,
  recordAmountQuery,
  recordCapNotice,
  recordPaymentMethodMatches,
  recordSeeAllHref,
} from "@/lib/record-search";

const ALL_ROUTES = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/contacts", label: "Contacts" },
  { href: "/companies", label: "Companies" },
  { href: "/pipeline", label: "Pipeline" },
  { href: "/visits", label: "Visits" },
  { href: "/invoices", label: "Invoices" },
  { href: "/payments", label: "Payments" },
  { href: "/refunds", label: "Refunds" },
  { href: "/money-calendar", label: "Money calendar" },
  { href: "/coming-up", label: "Coming up" },
  { href: "/quotes", label: "Quotes" },
  { href: "/services", label: "Services" },
  { href: "/automations", label: "Automations" },
  { href: "/reports", label: "Reports" },
  { href: "/settings", label: "Settings" },
];

const ACTION_ROUTES = [
  ...ALL_ROUTES,
  { href: "/leads", label: "Leads" },
  { href: "/calendar", label: "Calendar" },
];
const ALL_ACTIONS = { routes: ACTION_ROUTES, canWrite: true, canWriteContacts: true };

test("empty input shows quick actions first and pages in the requested order", () => {
  const pages = searchPageCommands(ALL_ROUTES);
  assert.deepEqual(
    pages.map((page) => page.label),
    [
      "Dashboard",
      "Contacts",
      "Companies",
      "Pipeline",
      "Visits",
      "Invoices",
      "Payments",
      "Refunds",
      "Money calendar",
      "Coming up",
      "Owed to you",
      "Quotes",
      "Services",
      "Automations",
      "Reports",
      "Settings",
    ],
  );
  const actions = searchActionCommands(ALL_ACTIONS);
  assert.deepEqual(
    actions.slice(0, 5).map((action) => action.label),
    ["Add contact", "Add invoice", "New automation", "Add deal", "Add company"],
  );
  assert.equal(actions[0].href, "/contacts?new=1");
  assert.equal(actions[1].href, "/quotes?status=accepted");
  assert.equal(actions[2].href, "/automations?new=1");
  assert.equal(actions[3].href, "/pipeline?new=1");
  assert.equal(actions[4].href, "/companies?new=1");
});

test("only existing pages and permitted actions are returned", () => {
  const limitedRoutes = [
    { href: "/dashboard", label: "Dashboard" },
    { href: "/contacts", label: "Workspace contacts" },
  ];
  const pages = searchPageCommands(limitedRoutes);
  assert.deepEqual(pages.map((page) => page.label), ["Dashboard", "Workspace contacts"]);
  assert.equal(pages.some((page) => page.href.startsWith("/settings")), false);

  const actions = searchActionCommands({
    routes: limitedRoutes,
    canWrite: true,
    canWriteContacts: false,
  });
  assert.deepEqual(actions, []);

  const staffActions = searchActionCommands({
    routes: ACTION_ROUTES,
    canWrite: false,
    canWriteContacts: true,
  }).map((action) => action.id);
  assert.ok(staffActions.includes("action:add-contact"));
  assert.ok(staffActions.includes("action:add-deal"));
  assert.ok(staffActions.includes("action:add-company"));
  assert.ok(staffActions.includes("action:add-lead"));
  assert.ok(staffActions.includes("action:add-booking"));
  assert.equal(staffActions.includes("action:add-invoice"), false);
  assert.equal(staffActions.includes("action:new-automation"), false);
  assert.equal(staffActions.includes("action:new-quote"), false);
  assert.equal(staffActions.includes("action:invite-member"), false);

  const contactOnlyActions = searchActionCommands({
    routes: [{ href: "/contacts", label: "Contacts" }],
    canWrite: true,
    canWriteContacts: true,
  });
  assert.deepEqual(contactOnlyActions.map((action) => action.id), ["action:add-contact"]);
});

test("typing filters pages and actions by name, related words, and purpose", () => {
  const pages = searchPageCommands(ALL_ROUTES);
  const pageLabels = (query) => filterSearchCommands(pages, query).map((page) => page.label);
  assert.deepEqual(pageLabels("billing"), ["Invoices"]);
  assert.deepEqual(pageLabels("stats"), ["Reports"]);
  assert.ok(pageLabels("calendar").includes("Visits"));
  assert.ok(pageLabels("people").includes("Contacts"));
  assert.deepEqual(pageLabels("coming up"), ["Coming up"]);
  assert.deepEqual(pageLabels("refunded"), ["Refunds"]);
  assert.deepEqual(pageLabels("overdue"), ["Owed to you"]);
  assert.deepEqual(pageLabels("money calendar"), ["Money calendar"]);
  assert.ok(pageLabels("owed").includes("Owed to you"));
  assert.equal(pages.find((page) => page.label === "Owed to you")?.href, "/reports?view=owed");
  assert.equal(pages.find((page) => page.label === "Payments")?.href, "/payments");
  assert.match(pageLabels("   ")[0], /^Dashboard$/);
  assert.deepEqual(pageLabels("nothing-matches-this"), []);

  const actions = searchActionCommands(ALL_ACTIONS);
  const actionLabels = (query) => filterSearchCommands(actions, query).map((action) => action.label);
  assert.ok(actionLabels("bill").includes("Add invoice"));
  assert.ok(actionLabels("workflow").includes("New automation"));
  assert.ok(actionLabels("estimate").includes("New quote"));
  assert.ok(actionLabels("book").includes("Add booking"));
  assert.ok(actionLabels("invite").includes("Invite member"));
  assert.ok(actionLabels("new person").includes("Add contact"));
  assert.deepEqual(actionLabels("nothing-matches-this"), []);
});

test("keyboard navigation wraps, runs the highlighted item, closes, and ignores Tab", () => {
  assert.deepEqual(clampSearchIndex(5, 3), 2);
  assert.deepEqual(clampSearchIndex(-1, 3), 0);
  assert.deepEqual(clampSearchIndex(0, 0), -1);
  assert.deepEqual(searchPaletteKey("ArrowDown", 0, 3), { type: "move", index: 1 });
  assert.deepEqual(searchPaletteKey("ArrowDown", 2, 3), { type: "move", index: 0 });
  assert.deepEqual(searchPaletteKey("ArrowUp", 0, 3), { type: "move", index: 2 });
  assert.deepEqual(searchPaletteKey("Enter", 1, 3), { type: "run", index: 1 });
  assert.deepEqual(searchPaletteKey("Escape", 1, 3), { type: "close" });
  assert.deepEqual(searchPaletteKey("Tab", 1, 3), { type: "ignore" });
  assert.deepEqual(searchPaletteKey("ArrowDown", 0, 0), { type: "ignore" });
  assert.deepEqual(searchPaletteKey("Enter", 0, 0), { type: "ignore" });
});

test("money pages appear only when their route exists and the money words find them", () => {
  const noMoneyRoutes = ALL_ROUTES.filter(
    (route) => !["/payments", "/refunds", "/money-calendar", "/coming-up", "/reports"].includes(route.href),
  );
  const labels = searchPageCommands(noMoneyRoutes).map((page) => page.label);
  assert.deepEqual(labels, [
    "Dashboard",
    "Contacts",
    "Companies",
    "Pipeline",
    "Visits",
    "Invoices",
    "Quotes",
    "Services",
    "Automations",
    "Settings",
  ]);

  const staffLabels = searchPageCommands(ALL_ROUTES, { showMoney: false }).map((page) => page.label);
  for (const hidden of ["Payments", "Refunds", "Money calendar", "Coming up", "Owed to you"]) {
    assert.equal(staffLabels.includes(hidden), false, `staff does not see ${hidden}`);
  }
  assert.ok(staffLabels.includes("Invoices"));
  assert.ok(staffLabels.includes("Reports"));
});

test("amount search is near, not exact, and method words name stored methods", () => {
  assert.equal(recordAmountQuery("8000"), "8000");
  assert.equal(recordAmountQuery("8,000"), "8000");
  assert.equal(recordAmountQuery("₱8000"), "8000");
  assert.equal(recordAmountQuery("8,000.50"), "8000.50");
  assert.equal(recordAmountQuery("ana"), null);
  assert.equal(recordAmountQuery("8000.123"), null);
  assert.equal(recordAmountQuery("8"), null);

  assert.equal(recordAmountMatches(800000, "8000"), true);
  assert.equal(recordAmountMatches(800000, "₱8,000"), true);
  assert.equal(recordAmountMatches(800050, "8000"), true);
  assert.equal(recordAmountMatches(1800000, "8000"), true);
  assert.equal(recordAmountMatches(800050, "8000.50"), true);
  assert.equal(recordAmountMatches(80000, "8000"), false, "₱800.00 is not near ₱8,000.00");
  assert.equal(recordAmountMatches(800000, "8000.50"), false);

  assert.deepEqual(recordPaymentMethodMatches("bank"), ["bank_transfer"]);
  assert.deepEqual(recordPaymentMethodMatches("Bank transfer"), ["bank_transfer"]);
  assert.deepEqual(recordPaymentMethodMatches("bank_transfer"), ["bank_transfer"]);
  assert.deepEqual(recordPaymentMethodMatches("transfer"), ["bank_transfer"]);
  assert.deepEqual(recordPaymentMethodMatches("cash"), ["cash"]);
  assert.deepEqual(recordPaymentMethodMatches("card"), ["card"]);
  assert.deepEqual(recordPaymentMethodMatches("check"), ["cheque"]);
  assert.deepEqual(recordPaymentMethodMatches("ana"), []);
  assert.equal(recordSeeAllHref("refunds", "ana"), "/refunds");
  assert.equal(recordSeeAllHref("payments", "ana"), "/payments?q=ana");

  assert.equal(RECORD_SEARCH_AMOUNT_SCAN_LIMIT, 500);
  assert.equal(RECORD_SEARCH_INVOICE_MATCH_LIMIT, 200);
  assert.equal(
    recordCapNotice("payments", { amountCut: true, invoiceCut: false }),
    "Only the newest 500 payments are searched.",
  );
  assert.equal(
    recordCapNotice("refunds", { amountCut: true, invoiceCut: false }),
    "Only the newest 500 refunds are searched.",
  );
  assert.equal(
    recordCapNotice("payments", { amountCut: false, invoiceCut: true }),
    "Only the newest 200 invoices are searched.",
  );
  assert.equal(
    recordCapNotice("refunds", { amountCut: false, invoiceCut: true }),
    "Only the newest 200 invoices are searched.",
  );
  assert.equal(
    recordCapNotice("payments", { amountCut: true, invoiceCut: true }),
    "Only the newest 500 payments and newest 200 invoices are searched.",
  );
  assert.equal(recordCapNotice("payments", { amountCut: false, invoiceCut: false }), null);
});

test("global search reads payments and refunds with plain labels and opens each record", () => {
  const reader = readFileSync("lib/db/record-search.ts", "utf8");
  const overlay = readFileSync("components/client/GlobalSearch.tsx", "utf8");
  const commands = readFileSync("lib/search-commands.ts", "utf8");

  assert.match(reader, /key: "payments"/);
  assert.match(reader, /key: "refunds"/);
  assert.ok(reader.indexOf('key: "payments"') < reader.indexOf('key: "refunds"'));
  assert.match(reader, /recordPaymentMethodMatches\(search\)/);
  assert.match(reader, /recordAmountMatches\(row\.amount_cents, search\)/);
  assert.match(reader, /note\.ilike/);
  assert.match(reader, /kind: "Payment"/);
  assert.match(reader, /kind: "Refund"/);
  assert.match(reader, /status: row\.refunded_at \? "Refunded" : null/);
  assert.match(reader, /status: "Refunded"/);
  assert.match(reader, /href: `\/payments\/\$\{row\.id\}`/);
  assert.match(reader, /\.not\("refunded_at", "is", null\)/);
  assert.match(reader, /if \(!hasQuotes \|\| !showMoneyResults\)/);
  assert.match(reader, /RECORD_SEARCH_AMOUNT_SCAN_LIMIT/);
  assert.match(reader, /recordCapNotice\("payments"/);
  assert.match(reader, /recordCapNotice\("refunds"/);
  assert.equal(reader.includes("refundFilter"), false, "refunded money stays in search");

  assert.match(overlay, /item\.kind/);
  assert.match(overlay, /item\.status/);
  assert.match(overlay, /section\.notice/);
  assert.match(overlay, /rounded-control border border-hairline/);
  assert.doesNotMatch(overlay, /shadow/);
  assert.match(overlay, /searchPageCommands\(routes, \{ showMoney \}\)/);
  const action = readFileSync("app/(client)/search-actions.ts", "utf8");
  assert.match(action, /canSeeMoney\(role\) && role === "client_admin"/);

  assert.match(commands, /href: "\/payments"/);
  assert.match(commands, /href: "\/refunds"/);
  assert.match(commands, /href: "\/money-calendar"/);
  assert.match(commands, /href: "\/coming-up"/);
  assert.match(commands, /href: "\/reports\?view=owed"/);
  assert.match(commands, /route: "\/reports"/);
});

test("the palette keeps the modal shell, shortcut, exact empty line, and auto-open forms", () => {
  const overlaySource = readFileSync("components/client/GlobalSearch.tsx", "utf8");
  const shellSource = readFileSync("components/client/AppShell.tsx", "utf8");
  const personSource = readFileSync("components/client/AddPersonDialog.tsx", "utf8");
  const companySource = readFileSync("components/client/AddCompanyDialog.tsx", "utf8");
  const leadSource = readFileSync("components/client/AddLeadDialog.tsx", "utf8");
  const pipelineSource = readFileSync("components/client/PipelineView.tsx", "utf8");
  const automationSource = readFileSync(
    "components/client/automations/AutomationsWorkspace.tsx",
    "utf8",
  );

  assert.match(overlaySource, /role="combobox"/);
  assert.match(overlaySource, /role="listbox"/);
  assert.match(overlaySource, /role="option"/);
  assert.match(overlaySource, /aria-activedescendant/);
  assert.match(overlaySource, /searchPaletteKey/);
  assert.match(overlaySource, /recordSearchEmpty/);
  assert.match(overlaySource, /filterSearchCommands/);
  assert.match(shellSource, /routes=\{nav\}/);
  assert.match(shellSource, /canWriteContacts=\{canWriteContacts\}/);
  assert.match(personSource, /defaultOpen/);
  assert.match(companySource, /createCompanyAction/);
  assert.match(leadSource, /defaultOpen/);
  assert.match(pipelineSource, /initialCreateOpen/);
  assert.match(automationSource, /initialCreateOpen/);
});
