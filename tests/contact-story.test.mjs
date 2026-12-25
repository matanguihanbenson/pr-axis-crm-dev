import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ContactRecentActivityCard } from "@/components/client/contacts/ContactRecentActivityCard";
import {
  CONTACT_ACTIVITY_COPY,
  CONTACT_ACTIVITY_LIMIT,
  buildContactActivity,
  contactActivityHref,
  mapContactQuoteActivity,
} from "@/lib/contact-activity";
import { PROJECTS_EMPTY } from "@/lib/projects";

mock.module("server-only", () => ({}));
mock.module("@/components/client/projects/ProjectDialog", () => ({ ProjectDialog: () => null }));
const { getContactQuoteActivity } = await import("@/lib/db/contact-activity");
const { ProjectsBlock } = await import("@/components/client/projects/ProjectsBlock");

const TODAY = "2026-12-20";
const TIME_ZONE = "Asia/Manila";

function event(index, overrides = {}) {
  const day = String(index % 28 + 1).padStart(2, "0");
  return {
    key: `invoice:inv-${index}`,
    kind: "invoice",
    at: `2026-12-${day}T10:00:00.000Z`,
    date: `2026-12-${day}`,
    line: `Invoice INV-${String(index).padStart(4, "0")} created`,
    amountCents: 10000 + index,
    currency: "USD",
    href: `/invoices/inv-${index}`,
    ...overrides,
  };
}

test("recent activity keeps the newest eight across invoices, payments and quotes", () => {
  const invoiceEvents = [
    event(1, { at: "2026-12-01T10:00:00.000Z", date: "2026-12-01" }),
    event(2, { at: "2026-12-05T10:00:00.000Z", date: "2026-12-05" }),
    event(3, { at: "2026-12-09T10:00:00.000Z", date: "2026-12-09" }),
    event(4, { at: "2026-12-13T10:00:00.000Z", date: "2026-12-13" }),
    event(5, { at: "2026-12-17T10:00:00.000Z", date: "2026-12-17" }),
  ];
  const quoteEvents = [
    event(6, {
      key: "quote:q-6",
      kind: "quote",
      at: "2026-12-18T10:00:00.000Z",
      date: "2026-12-18",
      line: "Quote Q-100 sent: Kitchen remodel",
      amountCents: 100000,
      href: "/quotes/q-6",
    }),
  ];
  const paymentEvents = [
    event(7, {
      key: "payment:inv-1:0",
      kind: "payment",
      at: "2026-12-19T10:00:00.000Z",
      date: "2026-12-19",
      line: "Payment received on invoice INV-0001",
      amountCents: 4000,
    }),
  ];

  const data = buildContactActivity({
    invoiceEvents: [...invoiceEvents, ...paymentEvents],
    quoteEvents,
  });
  assert.equal(CONTACT_ACTIVITY_LIMIT, 8);
  assert.equal(data.rows.length, 7, "all seven rows fit under the cap");
  assert.equal(data.total, 7);
  assert.equal(data.hasMore, false);
  assert.equal(data.rows[0].key, "payment:inv-1:0");
  assert.equal(data.rows[0].kind, "payment");
  assert.equal(data.rows[0].line, "Payment received on invoice INV-0001");
  assert.equal(data.rows[0].amountCents, 4000);
  assert.equal(data.rows[1].key, "quote:q-6");
  assert.deepEqual(
    data.rows.map((row) => row.at),
    [...data.rows.map((row) => row.at)].sort().reverse(),
    "newest first",
  );

  const many = buildContactActivity({
    invoiceEvents: Array.from({ length: 12 }, (_, index) =>
      event(index + 1, {
        at: `2026-12-${String(index + 1).padStart(2, "0")}T10:00:00.000Z`,
        date: `2026-12-${String(index + 1).padStart(2, "0")}`,
      }),
    ),
    quoteEvents: [],
    limit: 99,
  });
  assert.equal(many.rows.length, 8, "the business limit is always eight");
  assert.equal(many.total, 12);
  assert.equal(many.hasMore, true);
  assert.equal(many.rows[0].key, "invoice:inv-12");
  assert.equal(many.rows[7].key, "invoice:inv-5");

  const hidden = buildContactActivity({
    invoiceEvents: many.rows,
    quoteEvents,
    canSeeMoney: false,
  });
  assert.deepEqual(hidden, { rows: [], hasMore: false, total: 0 });
  assert.equal(JSON.stringify(hidden).includes("amountCents"), false);
});

test("quote activity reads status, total and business day from the shared quote helpers", () => {
  const raw = [
    {
      id: "q-accepted",
      number: "Q-100",
      title: "Kitchen remodel",
      status: "accepted",
      valid_until: "2026-12-31",
      answer_source: "customer",
      created_at: "2026-12-19T16:30:00.000Z",
      lines: [
        { quantity: 2, unit_price_cents: 50000 },
        { quantity: 1, unit_price_cents: 25000 },
      ],
    },
    {
      id: "q-expired",
      number: "Q-101",
      title: "",
      status: "sent",
      valid_until: "2026-12-01",
      answer_source: null,
      created_at: "2026-12-10T16:30:00.000Z",
      lines: [{ quantity: 1, unit_price_cents: 0 }],
    },
    { id: "q-bad", number: "Q-102", status: "unknown", created_at: "2026-12-19T00:00:00.000Z" },
  ];
  const rows = mapContactQuoteActivity(raw, {
    today: TODAY,
    timeZone: TIME_ZONE,
    currency: "USD",
  });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].kind, "quote");
  assert.equal(rows[0].line, "Quote Q-100 accepted: Kitchen remodel");
  assert.equal(rows[0].amountCents, 125000);
  assert.equal(rows[0].currency, "USD");
  assert.equal(rows[0].date, "2026-12-20", "Manila day, not the UTC one");
  assert.equal(rows[0].href, "/quotes/q-accepted");
  assert.equal(rows[1].line, "Quote Q-101 expired");
  assert.equal(rows[1].amountCents, 0);
  assert.equal(CONTACT_ACTIVITY_COPY.quoteLine("Q-1", "Sent", " Fix "), "Quote Q-1 sent: Fix");
});

test("recent activity empty state reads a plain line with no See all, and rows carry date, words and amount", () => {
  const empty = buildContactActivity({ invoiceEvents: [], quoteEvents: [] });
  assert.equal(empty.rows.length, 0);
  assert.equal(empty.hasMore, false);
  assert.equal(CONTACT_ACTIVITY_COPY.empty, "No invoices, payments or quotes for this person yet.");
  assert.equal(contactActivityHref("contact-1"), "/contacts/contact-1?tab=activity");

  const emptyHtml = renderToStaticMarkup(
    createElement(ContactRecentActivityCard, {
      data: empty,
      contactId: "contact-1",
      currency: "USD",
    }),
  );
  assert.ok(emptyHtml.includes("Recent money activity"));
  assert.ok(emptyHtml.includes("No invoices, payments or quotes for this person yet."));
  assert.equal(emptyHtml.includes("See all"), false);
  assert.equal(emptyHtml.includes("shadow-"), false);

  const data = buildContactActivity({
    invoiceEvents: [event(1, { at: "2026-12-18T10:00:00.000Z", date: "2026-12-18" })],
    quoteEvents: [
      event(2, {
        key: "quote:q-1",
        kind: "quote",
        at: "2026-12-19T10:00:00.000Z",
        date: "2026-12-19",
        line: "Quote Q-100 sent: Kitchen remodel",
        amountCents: 125000,
        href: "/quotes/q-1",
      }),
    ],
  });
  const html = renderToStaticMarkup(
    createElement(ContactRecentActivityCard, {
      data,
      contactId: "contact-1",
      currency: "USD",
    }),
  );
  for (const expected of [
    "Recent money activity",
    "See all",
    'href="/contacts/contact-1?tab=activity"',
    "Quote Q-100 sent: Kitchen remodel",
    "$1,250",
    "Dec 19, 2026",
    "Invoice INV-0001 created",
    "$100.01",
    "Dec 18, 2026",
    'href="/quotes/q-1"',
    'href="/invoices/inv-1"',
    "min-h-11",
  ]) {
    assert.ok(html.includes(expected), `the card shows ${expected}`);
  }
  assert.equal(html.includes("shadow-"), false);
});

test("the quote activity reader is tenant scoped, newest first and capped just past the limit", async () => {
  const calls = [];
  const quotes = [
    {
      id: "q-1",
      tenant_id: "tenant-a",
      contact_id: "person-a",
      number: "Q-100",
      title: "Kitchen remodel",
      status: "sent",
      valid_until: "2026-12-31",
      answer_source: null,
      created_at: "2026-12-19T10:00:00.000Z",
      lines: [{ quantity: 1, unit_price_cents: 125000 }],
    },
    {
      id: "q-other",
      tenant_id: "tenant-b",
      contact_id: "person-b",
      number: "Q-SECRET",
      title: "Other business quote",
      status: "sent",
      valid_until: "2026-12-31",
      answer_source: null,
      created_at: "2026-12-20T10:00:00.000Z",
      lines: [{ quantity: 1, unit_price_cents: 999900 }],
    },
  ];
  const client = {
    from(table) {
      const call = { table, eq: [], order: [], limit: null };
      calls.push(call);
      const builder = {
        select() {
          return builder;
        },
        eq(column, value) {
          call.eq.push([column, value]);
          return builder;
        },
        order(column, options) {
          call.order.push([column, options]);
          return builder;
        },
        limit(value) {
          call.limit = value;
          return builder;
        },
        returns() {
          let rows = quotes.filter((row) =>
            call.eq.every(([column, value]) => row[column] === value),
          );
          for (const [column, options] of [...call.order].reverse()) {
            rows = [...rows].sort((left, right) => {
              const a = String(left[column] ?? "");
              const b = String(right[column] ?? "");
              return options?.ascending === false ? b.localeCompare(a) : a.localeCompare(b);
            });
          }
          return Promise.resolve({ data: rows.slice(0, call.limit ?? rows.length), error: null });
        },
      };
      return builder;
    },
  };

  const result = await getContactQuoteActivity(client, "tenant-a", "person-a", {
    today: TODAY,
    timeZone: TIME_ZONE,
    currency: "USD",
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok) return;
  assert.equal(calls.length, 1);
  assert.equal(calls[0].table, "quotes");
  assert.deepEqual(calls[0].eq, [
    ["tenant_id", "tenant-a"],
    ["contact_id", "person-a"],
  ]);
  assert.deepEqual(calls[0].order, [
    ["created_at", { ascending: false }],
    ["id", { ascending: false }],
  ]);
  assert.equal(calls[0].limit, CONTACT_ACTIVITY_LIMIT + 1);
  assert.equal(result.data.length, 1);
  assert.equal(result.data[0].line, "Quote Q-100 sent: Kitchen remodel");
  assert.equal(result.data[0].amountCents, 125000);
  assert.equal(JSON.stringify(result.data).includes("Q-SECRET"), false);
  assert.equal(JSON.stringify(result.data).includes("Other business quote"), false);

  const reader = readFileSync("lib/db/contact-activity.ts", "utf8");
  assert.match(reader, /\.eq\("tenant_id", tenantId\)/);
  assert.match(reader, /\.eq\("contact_id", contactId\)/);
  assert.match(reader, /quotes_tenant_contact_created_idx/);
  assert.equal(
    (reader.match(/\.from\("customer_invoices"\)/g) ?? []).length,
    0,
    "invoices and payments come from the existing Money read",
  );
  assert.equal(reader.includes(".rpc("), false);
});

test("projects block shows status, tracked hours and project links, and empties to No projects yet.", () => {
  const project = {
    id: "project-1",
    name: "Website build",
    companyId: null,
    companyName: null,
    contactId: "contact-1",
    contactName: "Ana Client",
    valueCents: null,
    startDate: null,
    dueDate: "2026-12-30",
    stage: "in_progress",
    notes: null,
    estimatedMinutes: null,
    updatedAt: "2026-12-20T10:00:00.000Z",
  };
  const html = renderToStaticMarkup(
    createElement(ProjectsBlock, {
      projects: [project],
      timeZone: TIME_ZONE,
      currency: "USD",
      emptyLine: PROJECTS_EMPTY.contact,
      hoursByProject: { "project-1": { totalMinutes: 210 } },
    }),
  );
  for (const expected of [
    "Projects",
    "Website build",
    "In progress",
    "3.5 h tracked",
    "Due Dec 30, 2026",
    'href="/projects/project-1"',
    "min-h-11",
  ]) {
    assert.ok(html.includes(expected), `the project block shows ${expected}`);
  }
  assert.equal(html.includes("No projects yet."), false);
  assert.equal(html.includes("shadow-"), false);

  assert.equal(PROJECTS_EMPTY.contact, "No projects yet.");
  const emptyHtml = renderToStaticMarkup(
    createElement(ProjectsBlock, {
      projects: [],
      timeZone: TIME_ZONE,
      currency: "USD",
      emptyLine: PROJECTS_EMPTY.contact,
      hoursByProject: {},
    }),
  );
  assert.ok(emptyHtml.includes("No projects yet."));
  assert.equal(emptyHtml.includes("shadow-"), false);

  const blockSource = readFileSync("components/client/projects/ProjectsBlock.tsx", "utf8");
  const pageBlocksSource = readFileSync("components/client/ContactPageBlocks.tsx", "utf8");
  const pageSource = readFileSync("app/(client)/contacts/[id]/page.tsx", "utf8");
  assert.match(blockSource, /hoursByProject/);
  assert.match(blockSource, /formatHours\(hoursByProject\[project\.id\]\?\.totalMinutes \?\? 0\)/);
  assert.match(blockSource, /href=\{`\/projects\/\$\{project\.id\}`\}/);
  assert.match(pageBlocksSource, /emptyLine=\{PROJECTS_EMPTY\.contact\}/);
  assert.match(pageBlocksSource, /hoursByProject=\{hoursByProject\}/);
  assert.match(pageSource, /getProjectTimeTotals\(supabase, tenantId, \{/);
  assert.match(pageSource, /projectIds: projects\.data\.map\(\(project\) => project\.id\)/);
  const timeReader = readFileSync("lib/db/time-entries.ts", "utf8");
  const totals = timeReader.slice(timeReader.indexOf("export async function getProjectTimeTotals"));
  assert.match(totals, /\.eq\("tenant_id", tenantId\)/);
  assert.match(totals, /\.in\("project_id", ids\)/);
  assert.match(totals, /\.not\("minutes", "is", null\)/);
});

test("the contact page gates money and recent activity on canSeeMoney and wires the three story blocks", () => {
  const page = readFileSync("app/(client)/contacts/[id]/page.tsx", "utf8");
  const activityCard = readFileSync(
    "components/client/contacts/ContactRecentActivityCard.tsx",
    "utf8",
  );

  assert.match(page, /import \{ can, canSeeMoney \} from "@\/lib\/auth\/roles"/);
  assert.match(page, /const showMoney = canSeeMoney\(role\)/);
  assert.match(page, /page && hasQuotes && showMoney\s*\n\s*\? getContactMoney\(supabase, tenantId, id, \{/);
  assert.match(page, /addedOn: record\.created_at/);
  assert.match(page, /page && hasQuotes && showMoney\s*\n\s*\? getContactQuoteActivity\(supabase, tenantId, id, \{/);
  assert.match(page, /showMoney && contactMoney && contactMoney\.ok && quoteActivity && quoteActivity\.ok/);
  assert.match(page, /invoiceEvents: contactMoney\.data\.activity/);
  assert.match(page, /quoteEvents: quoteActivity\.data/);
  assert.match(page, /page\?\.data && hasQuotes && showMoney && recentActivity/);
  assert.match(page, /<ContactRecentActivityCard/);
  assert.ok(
    page.indexOf("<ContactMoneyCard") < page.indexOf("<ContactRecentActivityCard"),
    "recent activity follows the Money block",
  );
  assert.ok(
    page.indexOf("<ContactRecentActivityCard") < page.indexOf("<ContactTimeCard"),
    "recent activity stays beside Money and before Time",
  );
  assert.match(activityCard, /min-h-11/);
  assert.doesNotMatch(activityCard, /shadow-/);
});
