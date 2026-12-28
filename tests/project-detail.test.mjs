import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

/**
 * The complete project page: header facts with links and plain empty lines,
 * the three money numbers and their invoice links, the visits list and its
 * empty line, the last five activity rows with who and when, the pure money
 * totals, and the project help article.
 */

const { ProjectHeaderCard } = await import("@/components/client/projects/ProjectHeaderCard");
const { ProjectMoneyCard } = await import("@/components/client/projects/ProjectMoneyCard");
const { ProjectVisitsCard } = await import("@/components/client/projects/ProjectVisitsCard");
const { ProjectActivityCard } = await import("@/components/client/projects/ProjectActivityCard");
const {
  PROJECTS_EMPTY,
  PROJECT_HEADER_EMPTY,
  PROJECT_MONEY_EMPTY,
  PROJECT_RECENT_ACTIVITY,
  projectMoneyBlock,
  projectMoneyTotals,
} = await import("@/lib/projects");
const { invoiceTotalWords } = await import("@/lib/invoice-words");
const { formatDate, formatDateTime } = await import("@/lib/utils/format");
const { formatMoney } = await import("@/lib/utils/money");
const { ARTICLES } = await import("@/lib/guides-content");

const project = {
  id: "project-1",
  name: "Website build",
  companyId: "company-1",
  companyName: "Northwind Studio",
  contactId: "contact-1",
  contactName: "Mia Person",
  valueCents: 250000,
  startDate: "2026-12-01",
  dueDate: "2027-01-15",
  stage: "in_progress",
  notes: "Two phases.",
  updatedAt: "2026-12-01T10:00:00.000Z",
};

test("the header card shows the project facts, the client and company links and the value", () => {
  const html = renderToStaticMarkup(
    createElement(ProjectHeaderCard, { project, currency: "USD" }),
  );
  assert.match(html, /<h1[^>]*>Website build<\/h1>/);
  assert.match(html, /href="\/contacts\/contact-1"/);
  assert.match(html, /Mia Person/);
  assert.match(html, /href="\/companies\/company-1"/);
  assert.match(html, /Northwind Studio/);
  assert.match(html, /Status/);
  assert.match(html, /In progress/);
  assert.match(html, /Start date/);
  assert.match(html, /Target date/);
  assert.ok(html.includes(formatDate("2026-12-01T12:00:00Z", "UTC")));
  assert.ok(html.includes(formatDate("2027-01-15T12:00:00Z", "UTC")));
  assert.match(html, /Project value/);
  assert.ok(html.includes(formatMoney(2500, "USD")));
  for (const line of Object.values(PROJECT_HEADER_EMPTY)) {
    assert.equal(html.includes(line), false, `unexpected empty line ${line}`);
  }
});

test("the header card reads plain empty lines when facts are missing", () => {
  const html = renderToStaticMarkup(
    createElement(ProjectHeaderCard, {
      project: {
        ...project,
        name: "Bare project",
        contactId: null,
        contactName: null,
        companyId: null,
        companyName: null,
        valueCents: null,
        startDate: null,
        dueDate: null,
        stage: "plan",
      },
      currency: "USD",
    }),
  );
  for (const line of [
    PROJECT_HEADER_EMPTY.client,
    PROJECT_HEADER_EMPTY.company,
    PROJECT_HEADER_EMPTY.startDate,
    PROJECT_HEADER_EMPTY.targetDate,
    PROJECT_HEADER_EMPTY.value,
  ]) {
    assert.ok(html.includes(line), `missing empty line ${line}`);
  }
  assert.match(html, /Plan/);
  assert.doesNotMatch(html, /href="\/contacts\//);
  assert.doesNotMatch(html, /href="\/companies\//);
});

test("the money block shows the six lines, with Left for you as Paid minus Costs", () => {
  const money = {
    invoiceCount: 2,
    totalInvoicedCents: 35000,
    totalPaidCents: 29000,
    owedCents: 6000,
    currency: "USD",
    overdueCount: 1,
    otherCurrencies: [],
  };
  const html = renderToStaticMarkup(
    createElement(ProjectMoneyCard, {
      money,
      valueCents: 240000,
      currency: "USD",
      expenses: [
        { amountCents: 8000, currency: "USD" },
        { amountCents: 4000, currency: "USD" },
      ],
      costsEnabled: true,
    }),
  );
  for (const [label, cents] of [
    ["Project value", 240000],
    ["Invoiced", 35000],
    ["Paid", 29000],
    ["Still owed", 6000],
    ["Costs", 12000],
    ["Left for you", 17000],
  ]) {
    assert.ok(html.includes(label), `missing label ${label}`);
    assert.ok(
      html.includes(invoiceTotalWords(cents, "USD")),
      `missing money ${invoiceTotalWords(cents, "USD")}`,
    );
  }
  assert.equal((html.match(/href="\/invoices"/g) ?? []).length, 3);
  assert.equal(html.includes('href="/expenses"'), true);
  assert.equal(html.includes(PROJECTS_EMPTY.invoices), false);
});

test("the money block reads the exact empty line when the project has no money at all", () => {
  const html = renderToStaticMarkup(
    createElement(ProjectMoneyCard, {
      money: PROJECT_MONEY_EMPTY,
      valueCents: null,
      currency: "USD",
      expenses: [],
      costsEnabled: true,
    }),
  );
  assert.ok(html.includes("No money on this project yet."));
  assert.equal(html.includes('href="/invoices"'), false);
  assert.equal(html.includes("Invoiced"), false);
});

test("the money block counts the business currency only and names the rest", () => {
  const money = {
    invoiceCount: 2,
    totalInvoicedCents: 100000,
    totalPaidCents: 60000,
    owedCents: 40000,
    currency: "USD",
    overdueCount: 0,
    otherCurrencies: ["EUR", "PHP"],
  };
  const block = projectMoneyBlock({
    valueCents: 120000,
    money,
    expenses: [
      { amountCents: 5000, currency: "USD" },
      { amountCents: 9000, currency: "PHP" },
    ],
    currency: "USD",
    costsEnabled: true,
  });
  assert.equal(block.invoicedCents, 100000);
  assert.equal(block.paidCents, 60000);
  assert.equal(block.costsCents, 5000);
  assert.equal(block.leftCents, 55000);
  assert.equal(block.otherInvoices, "Invoices in EUR and PHP are not counted.");
  assert.deepEqual(block.otherCosts, [{ currency: "PHP", amountCents: 9000 }]);
  assert.equal(block.empty, false);

  const off = projectMoneyBlock({
    valueCents: null,
    money: PROJECT_MONEY_EMPTY,
    expenses: [{ amountCents: 9000, currency: "USD" }],
    currency: "USD",
    costsEnabled: false,
  });
  assert.equal(off.costsCents, null);
  assert.equal(off.leftCents, null);
  assert.equal(off.empty, false);
});

test("the money totals count sent and paid invoices and recorded payments, and skip draft and void", () => {
  const rows = [
    { state: "sent", totalCents: 10000, paidCents: 4000, owedCents: 6000, currency: "USD", paidByPayments: false },
    { state: "paid", totalCents: 20000, paidCents: 20000, owedCents: 0, currency: "USD", paidByPayments: true },
    { state: "paid", totalCents: 5000, paidCents: 0, owedCents: 0, currency: "USD", paidByPayments: false },
    { state: "draft", totalCents: 7000, paidCents: 0, owedCents: 7000, currency: "USD", paidByPayments: false },
    { state: "void", totalCents: 9000, paidCents: 0, owedCents: 0, currency: "USD", paidByPayments: false },
  ];
  assert.deepEqual(projectMoneyTotals(rows), {
    invoiceCount: 5,
    totalInvoicedCents: 35000,
    totalPaidCents: 24000,
    owedCents: 6000,
    currency: "USD",
    overdueCount: 0,
    otherCurrencies: [],
  });
  // An invoice marked paid by hand has no recorded payment, so it adds nothing.
  assert.equal(projectMoneyTotals([rows[2]]).totalPaidCents, 0);
  assert.deepEqual(projectMoneyTotals([]), PROJECT_MONEY_EMPTY);
  assert.deepEqual(projectMoneyTotals([]), {
    invoiceCount: 0,
    totalInvoicedCents: 0,
    totalPaidCents: 0,
    owedCents: 0,
    currency: null,
    overdueCount: 0,
    otherCurrencies: [],
  });
  const onlyDraft = projectMoneyTotals([rows[3]]);
  assert.equal(onlyDraft.invoiceCount, 1);
  assert.equal(onlyDraft.totalInvoicedCents, 0);
  assert.equal(onlyDraft.totalPaidCents, 0);
  assert.equal(onlyDraft.owedCents, 0);
});

test("the visits block lists each linked visit newest first with its link, and the exact empty line when none", () => {
  const visits = [
    {
      id: "visit-2",
      title: "Site check",
      startsAt: "2026-12-18T09:00:00Z",
      day: "Fri, Dec 18",
      time: "5:00 PM",
      serviceName: "Consultation",
      statusWords: "Confirmed",
      cancelled: false,
      href: "/booking/details/visit-2",
    },
    {
      id: "visit-1",
      title: "First visit",
      startsAt: "2026-12-10T09:00:00Z",
      day: "Thu, Dec 10",
      time: "5:00 PM",
      serviceName: null,
      statusWords: "Completed",
      cancelled: false,
      href: "/contacts/contact-1?tab=visits",
    },
  ];
  const html = renderToStaticMarkup(createElement(ProjectVisitsCard, { visits, workWord: "visit" }));
  assert.match(html, /href="\/booking\/details\/visit-2"/);
  assert.match(html, /href="\/contacts\/contact-1\?tab=visits"/);
  assert.match(html, /Consultation/);
  assert.match(html, /First visit/);
  assert.match(html, /Confirmed/);
  assert.ok(html.indexOf("Fri, Dec 18") < html.indexOf("Thu, Dec 10"), "newest first");
  assert.equal(html.includes(PROJECTS_EMPTY.visits), false);

  const empty = renderToStaticMarkup(createElement(ProjectVisitsCard, { visits: [] }));
  assert.ok(empty.includes("No visits on this project."));
});

test("recent activity shows the last five rows with who and when, and a plain line when none", () => {
  assert.equal(PROJECT_RECENT_ACTIVITY, 5);
  const events = Array.from({ length: 6 }, (_, index) => ({
    id: index + 1,
    kind: index === 0 ? "created" : "stage_changed",
    fromStage: "plan",
    toStage: "review",
    actorId: "user-1",
    actorLabel: `Actor ${6 - index}`,
    createdAt: `2026-12-1${6 - index}T10:00:00.000Z`,
  }));
  const html = renderToStaticMarkup(
    createElement(ProjectActivityCard, { events, timeZone: "UTC" }),
  );
  assert.match(html, /Recent activity/);
  assert.equal((html.match(/<li/g) ?? []).length, 5);
  assert.ok(html.includes("Project created"));
  assert.ok(html.includes("Actor 6"));
  assert.ok(html.includes(formatDateTime(events[0].createdAt, "UTC")));
  assert.ok(html.includes("Actor 2"));
  assert.equal(html.includes("Actor 1"), false, "the sixth row is cut");
  assert.equal(
    html.indexOf("2026-12-16") < html.indexOf("2026-12-15"),
    true,
    "newest first",
  );

  const empty = renderToStaticMarkup(
    createElement(ProjectActivityCard, { events: [], timeZone: "UTC" }),
  );
  assert.ok(empty.includes(PROJECTS_EMPTY.activity));
});

test("the project page uses the new blocks and drops the old invoice and timeline cards", () => {
  const page = readFileSync("app/(client)/projects/[id]/page.tsx", "utf8");
  for (const name of [
    "ProjectHeaderCard",
    "ProjectMoneyCard",
    "ProjectVisitsCard",
    "ProjectActivityCard",
    "TaskList",
  ]) {
    assert.ok(page.includes(`<${name}`), `missing ${name}`);
  }
  assert.match(page, /getProjectMoney\(/);
  assert.match(page, /getProjectVisits\(/);
  assert.match(page, /getProjectLastNotesSavedAt\(/);
  assert.match(page, /PROJECT_RECENT_ACTIVITY/);
  assert.equal(page.includes("listProjectInvoices"), false);
  assert.equal(page.includes("projectEventWords"), false);
  assert.equal(existsSync("lib/db/projects.ts"), true);
});

test("the project help article has numbered steps that match the page and no stale labels", () => {
  const article = ARTICLES.find(
    (entry) => entry.topic === "projects" && entry.slug === "one-project",
  );
  assert.ok(article, "the one-project article is missing");
  assert.ok(article.steps.length >= 9, `expected 9+ steps, got ${article.steps.length}`);
  for (const label of [
    "Client",
    "Status",
    "Start date",
    "Target date",
    "Project value",
    "No client",
    "No company",
    "No start date",
    "No target date",
    "No value",
    "Money",
    "Total invoiced",
    "Total paid",
    "Still owed",
    "No invoices on this project.",
    "Tasks",
    "Overdue",
    "Today",
    "This week",
    "Later",
    "Done",
    "No visits on this project.",
    "Recent activity",
    "No activity recorded yet.",
    "Quotes",
    "Open quotes",
    "Notes",
  ]) {
    assert.ok(article.labels.includes(label), `help labels missing ${label}`);
  }
  assert.ok(article.routes.includes("/invoices"));
  assert.ok(article.routes.includes("/projects/[id]"));
  const help = `${article.answer} ${article.steps.map((step) => `${step.text} ${step.see ?? ""}`).join(" ")} ${article.labels.join(" ")}`;
  assert.equal(help.includes("No invoice is linked to this project yet."), false);
  assert.equal(help.includes("What happened on this project, newest first."), false);
  assert.equal(help.includes("Timeline"), false);
  assert.equal(article.source.includes("ProjectHeaderCard.tsx"), true);
  assert.equal(article.source.includes("ProjectMoneyCard.tsx"), true);
  assert.equal(article.source.includes("ProjectVisitsCard.tsx"), true);
  assert.equal(article.source.includes("ProjectActivityCard.tsx"), true);
  assert.equal(existsSync("components/client/projects/ProjectHeaderCard.tsx"), true);
  assert.equal(existsSync("components/client/projects/ProjectMoneyCard.tsx"), true);
  assert.equal(existsSync("components/client/projects/ProjectVisitsCard.tsx"), true);
  assert.equal(existsSync("components/client/projects/ProjectActivityCard.tsx"), true);
});
