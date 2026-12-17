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

const ALL_ROUTES = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/contacts", label: "Contacts" },
  { href: "/companies", label: "Companies" },
  { href: "/pipeline", label: "Pipeline" },
  { href: "/visits", label: "Visits" },
  { href: "/invoices", label: "Invoices" },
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
    ALL_ROUTES.map((route) => route.label),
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
  assert.deepEqual(pageLabels("   "), ALL_ROUTES.map((route) => route.label));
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
  assert.match(overlaySource, /RECORD_SEARCH_EMPTY/);
  assert.match(overlaySource, /filterSearchCommands/);
  assert.match(shellSource, /routes=\{nav\}/);
  assert.match(shellSource, /canWriteContacts=\{canWriteContacts\}/);
  assert.match(personSource, /defaultOpen/);
  assert.match(companySource, /createCompanyAction/);
  assert.match(leadSource, /defaultOpen/);
  assert.match(pipelineSource, /initialCreateOpen/);
  assert.match(automationSource, /initialCreateOpen/);
});
