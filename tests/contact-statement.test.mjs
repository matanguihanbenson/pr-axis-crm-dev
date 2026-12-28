import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

const {
  CONTACT_STATEMENT,
  buildContactStatement,
  isStatementToken,
  statementLink,
} = await import("@/lib/contact-statement");
const { ContactStatementView } = await import("@/components/statement/ContactStatementView");
const {
  getContactStatementByToken,
  saveContactStatementToken,
  clearContactStatementToken,
} = await import("@/lib/db/contact-statements");
const {
  buildContactStatementPdf,
  contactStatementPdfFacts,
} = await import("@/lib/invoice-pdf");

const TODAY = "2026-12-20";
const TOKEN = "a".repeat(48);

function invoice(overrides = {}) {
  return {
    id: "invoice-a",
    number: "INV-100",
    state: "sent",
    issue_date: "2026-10-01",
    due_date: "2026-10-10",
    currency: "USD",
    total_cents: 20000,
    token: "b".repeat(48),
    created_at: "2026-10-01T10:00:00.000Z",
    payments: [{ amount_cents: 5000 }],
    ...overrides,
  };
}

function statementFor(rows, overrides = {}) {
  return buildContactStatement({
    contactName: "Ana Client",
    businessName: "Ana Studio",
    logoUrl: "https://cdn.example.test/ana.png",
    currency: "USD",
    today: TODAY,
    rows,
    ...overrides,
  });
}

test("statement totals use part payments, leave out paid and void invoices, and list oldest first", () => {
  const statement = statementFor([
    invoice({
      id: "invoice-newer",
      number: "INV-200",
      issue_date: "2026-11-15",
      due_date: "2026-12-25",
      total_cents: 12000,
      payments: [{ amount_cents: 2000 }],
    }),
    invoice({
      id: "invoice-older",
      number: "INV-100",
      issue_date: "2026-10-01",
      due_date: "2026-10-10",
      total_cents: 20000,
      payments: [{ amount_cents: 5000 }],
    }),
    invoice({ id: "invoice-paid", number: "INV-PAID", state: "paid", total_cents: 5000 }),
    invoice({ id: "invoice-void", number: "INV-VOID", state: "void", total_cents: 7000 }),
    invoice({ id: "invoice-draft", number: "INV-DRAFT", state: "draft", total_cents: 3000 }),
    invoice({
      id: "invoice-settled",
      number: "INV-SETTLED",
      total_cents: 4000,
      payments: [{ amount_cents: 4000 }],
    }),
  ]);

  assert.equal(statement.hasOpenInvoices, true);
  assert.deepEqual(
    statement.rows.map((row) => row.number),
    ["INV-100", "INV-200"],
    "oldest issue date first; paid, void, draft and fully paid invoices are left out",
  );
  assert.equal(statement.rows[0].totalWords, "$200.00");
  assert.equal(statement.rows[0].paidWords, "$50.00");
  assert.equal(statement.rows[0].owedWords, "$150.00");
  assert.equal(statement.rows[1].totalWords, "$120.00");
  assert.equal(statement.rows[1].paidWords, "$20.00");
  assert.equal(statement.rows[1].owedWords, "$100.00");
  assert.equal(statement.totalOwedCents, 25000);
  assert.equal(statement.totalOwedWords, "$250.00");
  assert.equal(statement.currency, "USD");
  assert.equal(statement.rows[0].issueDateWords, "Oct 1, 2026");
  assert.equal(statement.rows[0].dueDateWords, "Oct 10, 2026");
  assert.equal(statement.rows[0].href, "/invoices/invoice-older");
});

test("an invoice is marked overdue only after its due date while money is still owed", () => {
  const statement = statementFor([
    invoice({ id: "late", number: "INV-LATE", issue_date: "2026-12-01", due_date: "2026-12-19" }),
    invoice({ id: "today", number: "INV-TODAY", issue_date: "2026-12-01", due_date: "2026-12-20" }),
    invoice({ id: "later", number: "INV-LATER", issue_date: "2026-12-01", due_date: "2026-12-21" }),
  ]);
  const byNumber = Object.fromEntries(statement.rows.map((row) => [row.number, row]));
  assert.equal(byNumber["INV-LATE"].overdueWords, "Overdue by 1 day");
  assert.equal(byNumber["INV-TODAY"].overdueWords, null);
  assert.equal(byNumber["INV-LATER"].overdueWords, null);

  const publicStatement = statementFor(
    [invoice({ id: "late", number: "INV-LATE", issue_date: "2026-12-01", due_date: "2026-12-19" })],
    { publicView: true },
  );
  assert.equal(publicStatement.rows[0].overdueWords, "Overdue by 1 day");
  assert.equal(publicStatement.rows[0].href, `/i/${"b".repeat(48)}`);
});

test("a contact with nothing owed gets the short empty line, no invoice rows, and a zero total", () => {
  const statement = statementFor([]);
  assert.equal(statement.hasOpenInvoices, false);
  assert.equal(statement.rows.length, 0);
  assert.equal(statement.totalOwedCents, 0);
  assert.equal(statement.totalOwedWords, "$0.00");
  assert.equal(CONTACT_STATEMENT.empty, "Nothing is owed for this customer.");

  const html = renderToStaticMarkup(
    createElement(ContactStatementView, { statement }),
  );
  assert.ok(html.includes("Nothing is owed for this customer."));
  assert.ok(html.includes("Statement for Ana Client"));
  assert.ok(html.includes("Ana Studio"));
  assert.equal(html.includes("INV-100"), false);
});

test("the statement page shows the row facts, links, overdue mark and total in the business money format", () => {
  const statement = statementFor([
    invoice({ id: "invoice-older", number: "INV-100", issue_date: "2026-10-01", due_date: "2026-10-10" }),
  ]);
  const html = renderToStaticMarkup(
    createElement(ContactStatementView, { statement }),
  );
  for (const expected of [
    "Ana Studio",
    "ana.png",
    "Statement for Ana Client",
    "INV-100",
    "/invoices/invoice-older",
    "Issue date",
    "Oct 1, 2026",
    "Due date",
    "Oct 10, 2026",
    "Total",
    "$200.00",
    "Paid",
    "$50.00",
    "Still owed",
    "$150.00",
    "Overdue by 71 days",
    "Total still owed",
  ]) {
    assert.ok(html.includes(expected), `the statement shows ${expected}`);
  }
  assert.equal(html.includes("Try again"), false);
});

test("the public link is random-shaped, token-gated, and stops matching after it is turned off", async () => {
  assert.equal(isStatementToken(TOKEN), true);
  assert.equal(isStatementToken("not-a-token"), false);
  assert.equal(statementLink(TOKEN, "https://app.example.test/"), `https://app.example.test/s/${TOKEN}`);

  const state = {
    contacts: [
      {
        id: "contact-a",
        name: "Ana Client",
        tenant_id: "tenant-a",
        statement_token: null,
        tenant: {
          business_name: "Ana Studio",
          logo_url: null,
          currency_code: "USD",
          timezone: "Asia/Manila",
        },
      },
      {
        id: "contact-b",
        name: "Other Client",
        tenant_id: "tenant-b",
        statement_token: "c".repeat(48),
        tenant: {
          business_name: "Other Studio",
          logo_url: null,
          currency_code: "USD",
          timezone: "Asia/Manila",
        },
      },
    ],
    customer_invoices: [
      {
        id: "invoice-a",
        tenant_id: "tenant-a",
        contact_id: "contact-a",
        number: "INV-100",
        state: "sent",
        issue_date: "2026-10-01",
        due_date: "2026-10-10",
        currency: "USD",
        total_cents: 20000,
        token: "b".repeat(48),
        created_at: "2026-10-01T10:00:00.000Z",
        deleted_at: null,
        payments: [{ amount_cents: 5000 }],
      },
      {
        id: "invoice-other",
        tenant_id: "tenant-b",
        contact_id: "contact-b",
        number: "INV-SECRET",
        state: "sent",
        issue_date: "2026-10-01",
        due_date: "2026-10-10",
        currency: "USD",
        total_cents: 99900,
        token: "d".repeat(48),
        created_at: "2026-10-01T10:00:00.000Z",
        deleted_at: null,
        payments: [],
      },
    ],
  };

  const calls = [];
  function matches(row, filters) {
    return filters.every(([column, value]) => row[column] === value);
  }
  function project(rows) {
    return rows.map((row) => ({ ...row }));
  }
  const admin = {
    from(table) {
      const call = { table, op: "select", filters: [], orders: [], update: null };
      calls.push(call);
      const builder = {
        select() {
          return builder;
        },
        update(patch) {
          call.op = "update";
          call.update = patch;
          return builder;
        },
        eq(column, value) {
          call.filters.push([column, value]);
          return builder;
        },
        is(column, value) {
          call.filters.push([column, value]);
          return builder;
        },
        order(column, options) {
          call.orders.push([column, options]);
          return builder;
        },
        maybeSingle() {
          return Promise.resolve(execute(call, true));
        },
        returns() {
          return Promise.resolve(execute(call, false));
        },
        then(resolve, reject) {
          Promise.resolve(execute(call, false)).then(resolve, reject);
        },
      };
      return builder;
    },
  };
  function execute(call, single) {
    const rows = state[call.table] ?? [];
    if (call.op === "update") {
      const changed = rows.filter((row) => matches(row, call.filters));
      for (const row of changed) Object.assign(row, call.update);
      const data = project(changed);
      return { data: single ? data[0] ?? null : data, error: null };
    }
    let data = rows.filter((row) => matches(row, call.filters));
    for (const [column, options] of [...call.orders].reverse()) {
      data.sort((left, right) => {
        const a = String(left[column] ?? "");
        const b = String(right[column] ?? "");
        return options?.ascending === false ? b.localeCompare(a) : a.localeCompare(b);
      });
    }
    data = project(data);
    return { data: single ? data[0] ?? null : data, error: null };
  }

  const saved = await saveContactStatementToken(admin, "tenant-a", "contact-a", TOKEN);
  assert.equal(saved.ok, true);
  assert.equal(saved.data, TOKEN);

  const opened = await getContactStatementByToken(admin, TOKEN);
  assert.equal(opened.ok, true);
  if (opened.ok) {
    assert.ok(opened.data);
    assert.equal(opened.data.businessName, "Ana Studio");
    assert.equal(opened.data.contactName, "Ana Client");
    assert.equal(opened.data.rows.length, 1);
    assert.equal(opened.data.rows[0].number, "INV-100");
    assert.equal(opened.data.rows[0].href, `/i/${"b".repeat(48)}`);
    assert.equal(JSON.stringify(opened.data).includes("INV-SECRET"), false);
    assert.equal(JSON.stringify(opened.data).includes("Other Client"), false);
  }

  const beforeBad = calls.length;
  const malformed = await getContactStatementByToken(admin, "bad");
  assert.equal(malformed.ok, true);
  if (malformed.ok) assert.equal(malformed.data, null);
  assert.equal(calls.length, beforeBad, "a malformed token never queries the database");

  const wrongTenant = await clearContactStatementToken(admin, "tenant-b", "contact-a");
  assert.equal(wrongTenant.ok, true);
  if (wrongTenant.ok) assert.equal(wrongTenant.data, false);
  assert.equal(state.contacts[0].statement_token, TOKEN, "another business cannot turn the link off");

  const off = await clearContactStatementToken(admin, "tenant-a", "contact-a");
  assert.equal(off.ok, true);
  if (off.ok) assert.equal(off.data, true);

  const closed = await getContactStatementByToken(admin, TOKEN);
  assert.equal(closed.ok, true);
  if (closed.ok) assert.equal(closed.data, null, "the old link stops matching after turn-off");
});

test("the statement PDF uses the invoice PDF theme, font and facts", async () => {
  const statement = statementFor([
    invoice({ id: "invoice-older", number: "INV-100", issue_date: "2026-10-01", due_date: "2026-10-10" }),
  ]);
  const brand = { businessName: "Ana Studio", logoUrl: null, theme: "forest", mode: "light" };
  const facts = contactStatementPdfFacts(statement, brand);
  assert.equal(facts.theme, "forest");
  assert.equal(facts.mode, "light");
  assert.equal(facts.totalOwedWords, "$150.00");
  assert.equal(facts.rows[0].number, "INV-100");
  const bytes = await buildContactStatementPdf(facts);
  assert.equal(bytes.subarray(0, 5).toString("latin1"), "%PDF-");
  assert.match(bytes.toString("latin1"), /SFUIText/);

  const dark = await buildContactStatementPdf(
    contactStatementPdfFacts(statement, { ...brand, theme: "charcoal", mode: "dark" }),
  );
  assert.equal(dark.equals(bytes), false, "the business theme reaches the statement PDF");
});

test("the statement page, PDF route, public page and guards are wired to the shared reader", () => {
  const page = readFileSync("app/(client)/contacts/[id]/statement/page.tsx", "utf8");
  const route = readFileSync("app/(client)/contacts/[id]/statement/pdf/route.ts", "utf8");
  const publicPage = readFileSync("app/s/[token]/page.tsx", "utf8");
  const reader = readFileSync("lib/db/contact-statements.ts", "utf8");
  const card = readFileSync("components/client/contacts/ContactMoneyCard.tsx", "utf8");
  const routes = readFileSync("lib/http/guarded-routes.ts", "utf8");
  const publicPaths = readFileSync("lib/auth/public-paths.ts", "utf8");
  const migration = readFileSync(
    "supabase/migrations/20261223400000_contact_statement_link.sql",
    "utf8",
  );

  assert.ok(page.includes("getContactStatement(supabase, tenant.id, id, today)"));
  assert.ok(page.includes("getContactStatementToken"));
  assert.ok(page.includes("ContactStatementView"));
  assert.ok(page.includes("ContactStatementActions"));
  assert.ok(card.includes('href={`/contacts/${contactId}/statement`}'));
  assert.ok(route.includes("buildContactStatementPdfForBusiness"));
  assert.ok(publicPage.includes("getContactStatementByToken(admin, token)"));
  assert.equal(publicPage.includes("getClientSession") || publicPage.includes("requireClient"), false);
  assert.equal(publicPage.includes("tenant_id"), false, "the public page reads by token only");
  assert.ok(reader.includes(".eq(\"statement_token\", token).maybeSingle"));
  assert.ok(reader.includes(".update({ statement_token: null })"));
  assert.ok(reader.includes(".eq(\"tenant_id\", tenantId)"));
  assert.ok(reader.includes(".eq(\"contact_id\", contactId)"));
  assert.ok(reader.includes(".eq(\"state\", \"sent\")"));
  assert.ok(publicPaths.includes('"/s",'));
  const start = routes.indexOf('scope: "public-statement"');
  assert.ok(start > 0);
  const block = routes.slice(start, start + 230);
  assert.ok(block.includes("limit: 60"));
  assert.ok(block.includes("windowSeconds: 60"));
  assert.ok(block.includes('methods: ["GET"]'));
  assert.ok(migration.includes("add column if not exists statement_token text"));
  assert.match(migration, /create unique index if not exists contacts_statement_token_key/i);
  assert.match(migration, /contacts_statement_token_check/i);
});

test("a refunded payment is its own line and the totals do not count it twice", () => {
  const statement = buildContactStatement({
    contactName: "Ana",
    businessName: "Ana Studio",
    logoUrl: null,
    currency: "PHP",
    today: "2026-12-20",
    rows: [
      {
        id: "inv-1",
        number: "INV-1",
        state: "sent",
        issue_date: "2026-10-01",
        due_date: "2026-10-31",
        currency: "PHP",
        total_cents: 100000,
        payments: [
          { amount_cents: 100000, refunded_at: "2026-11-12T08:00:00.000Z" },
        ],
      },
    ],
  });
  assert.equal(statement.refunds.length, 1, "one refund line");
  assert.equal(statement.refunds[0].lineWords, "Refunded 12 November · −₱1,000.00");
  assert.equal(statement.rows[0].paidCents, 0, "a refunded payment is not paid money");
  assert.equal(statement.rows[0].owedCents, 100000, "the balance comes back");
  assert.equal(statement.totalOwedCents, 100000);
});

test("a statement without the refund column shows no refund line", () => {
  const statement = buildContactStatement({
    contactName: "Ana",
    businessName: "Ana Studio",
    logoUrl: null,
    currency: "PHP",
    today: "2026-12-20",
    rows: [
      {
        id: "inv-1",
        number: "INV-1",
        state: "sent",
        issue_date: "2026-10-01",
        due_date: "2026-10-31",
        currency: "PHP",
        total_cents: 100000,
        payments: [{ amount_cents: 40000 }],
      },
    ],
  });
  assert.equal(statement.refunds.length, 0);
  assert.equal(statement.rows[0].paidCents, 40000);
});
