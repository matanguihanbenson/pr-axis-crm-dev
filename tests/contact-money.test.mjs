import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ContactMoneyCard } from "@/components/client/contacts/ContactMoneyCard";
import {
  CONTACT_MONEY_COPY,
  CONTACT_MONEY_PAGE_SIZE,
  contactMoneyDayWords,
  contactMoneyHref,
  contactMoneyPage,
  mapContactMoney,
} from "@/lib/contact-money";

const TODAY = "2026-12-20";

function invoice(overrides = {}) {
  return {
    id: "inv-1",
    number: "INV-0001",
    state: "sent",
    total_cents: 10000,
    currency: "USD",
    issue_date: "2026-12-10",
    due_date: "2026-12-17",
    created_at: "2026-12-15T10:00:00.000Z",
    payments: [],
    ...overrides,
  };
}

const RAW = [
  invoice({
    id: "inv-sent",
    number: "INV-0001",
    state: "sent",
    total_cents: 10000,
    issue_date: "2026-12-10",
    due_date: "2026-12-17",
    created_at: "2026-12-15T10:00:00.000Z",
    payments: [{ amount_cents: 4000, paid_on: "2026-12-12" }],
  }),
  invoice({
    id: "inv-paid",
    number: "INV-0002",
    state: "paid",
    total_cents: 5000,
    issue_date: "2026-12-11",
    due_date: "2026-12-21",
    created_at: "2026-12-14T10:00:00.000Z",
    payments: [{ amount_cents: 5000, paid_on: "2026-12-13" }],
  }),
  invoice({
    id: "inv-draft",
    number: "INV-0003",
    state: "draft",
    total_cents: 7000,
    issue_date: "2026-12-12",
    due_date: "2026-12-26",
    created_at: "2026-12-13T10:00:00.000Z",
  }),
  invoice({
    id: "inv-void",
    number: "INV-0004",
    state: "void",
    total_cents: 8000,
    issue_date: "2026-12-13",
    due_date: "2026-12-23",
    created_at: "2026-12-12T10:00:00.000Z",
  }),
];

test("contact money uses the Dashboard rules for invoiced, paid and still owed", () => {
  const data = mapContactMoney(RAW, { today: TODAY, currency: "USD", page: 1 });

  assert.equal(data.hasInvoices, true);
  assert.equal(data.invoicedCents, 15000, "sent and paid totals count; draft and void do not");
  assert.equal(data.paidCents, 9000, "recorded payments count once, including part payments");
  assert.equal(data.owedCents, 6000, "only a sent invoice keeps its unpaid balance");
  assert.equal(data.firstInvoicedOn, "2026-12-10");
  assert.equal(data.lastPaymentOn, "2026-12-13");
  assert.equal(data.currency, "USD");
  assert.equal(data.totalInvoices, 4);
  assert.equal(data.addedOn, null);
  assert.equal(CONTACT_MONEY_PAGE_SIZE, 3);
  assert.equal(data.rows.length, 3, "the first view shows the last three invoices");
  assert.equal(data.hasMore, true);
  assert.deepEqual(
    data.rows.map((row) => row.id),
    ["inv-sent", "inv-paid", "inv-draft"],
    "newest first; the oldest invoice waits behind Show more",
  );

  const sent = data.rows[0];
  assert.equal(sent.number, "INV-0001");
  assert.equal(sent.amountCents, 10000);
  assert.equal(sent.stateWords, "Part paid");
  assert.equal(sent.tone, "warn");
  assert.equal(sent.dueWords, "3 days late");
  assert.equal(sent.href, "/invoices/inv-sent");

  const paid = data.rows[1];
  assert.equal(paid.stateWords, "Paid");
  assert.equal(paid.dueWords, "due 21 Dec");

  const draft = data.rows[2];
  assert.equal(draft.stateWords, "Draft");
  assert.equal(draft.dueWords, "due 26 Dec");

  const second = mapContactMoney(RAW, { today: TODAY, currency: "USD", page: 2 });
  assert.equal(second.rows.length, 4);
  assert.equal(second.rows[3].id, "inv-void");
  assert.equal(second.rows[3].stateWords, "Void");
  assert.equal(second.hasMore, false);
  assert.equal(contactMoneyPage("2"), 2);
  assert.equal(contactMoneyPage(undefined), 1);
  assert.equal(contactMoneyPage("999"), 100);
});

test("contact money due words match the Dashboard card words", () => {
  const rows = [
    invoice({ id: "late", number: "INV-LATE", due_date: "2026-12-17", created_at: "2026-12-15T10:00:00.000Z" }),
    invoice({ id: "tomorrow", number: "INV-TOMORROW", due_date: "2026-12-21", created_at: "2026-12-14T10:00:00.000Z" }),
    invoice({ id: "later", number: "INV-LATER", due_date: "2026-12-30", created_at: "2026-12-13T10:00:00.000Z" }),
    invoice({ id: "today", number: "INV-TODAY", due_date: "2026-12-20", created_at: "2026-12-12T10:00:00.000Z" }),
  ];
  const data = mapContactMoney(rows, { today: TODAY, currency: "USD", page: 2 });
  assert.deepEqual(
    data.rows.map((row) => row.dueWords),
    ["3 days late", "due tomorrow", "due 30 Dec", "due today"],
  );
});

test("contact money empty state reads the plain line with an invoices link", () => {
  const data = mapContactMoney([], { today: TODAY, currency: "USD" });
  assert.equal(data.hasInvoices, false);
  assert.equal(data.invoicedCents, 0);
  assert.equal(data.paidCents, 0);
  assert.equal(data.owedCents, 0);
  assert.equal(data.rows.length, 0);
  assert.equal(data.hasMore, false);
  assert.equal(CONTACT_MONEY_COPY.empty, "No invoices for this customer yet.");

  const html = renderToStaticMarkup(
    createElement(ContactMoneyCard, { data, contactId: "contact-1" }),
  );
  assert.ok(html.includes("Money"));
  assert.ok(html.includes("No invoices for this customer yet."));
  assert.ok(html.includes("Open invoices"));
  assert.ok(html.includes('href="/invoices?contact=contact-1"'));
  assert.ok(html.includes('href="/contacts/contact-1/statement"'), "the empty block still opens the statement");
  assert.equal(html.includes("Show more"), false);
  assert.equal(html.includes("Total billed"), false);
  assert.equal(html.includes("shadow-"), false);
});

test("contact money card shows three numbers, rows, first and last days and Show more", () => {
  const data = mapContactMoney(RAW, {
    today: TODAY,
    currency: "USD",
    page: 1,
    addedOn: "2026-12-01T10:00:00.000Z",
  });
  assert.equal(data.addedOn, "2026-12-01", "the contact added day uses the business zone");
  const html = renderToStaticMarkup(
    createElement(ContactMoneyCard, { data, contactId: "contact-1" }),
  );

  assert.ok(html.includes("Money"));
  assert.ok(html.includes("Total billed"));
  assert.ok(html.includes("Paid"));
  assert.ok(html.includes("Still owed"));
  assert.ok(html.includes("$150"));
  assert.ok(html.includes("$90"));
  assert.ok(html.includes("$60"));
  assert.ok(html.includes("Added Dec 1, 2026"));
  assert.ok(html.includes("4 invoices"));
  assert.ok(html.includes("First invoiced"));
  assert.ok(html.includes("Dec 10, 2026"));
  assert.ok(html.includes("Last payment"));
  assert.ok(html.includes("Dec 13, 2026"));
  assert.equal(
    (html.match(/href="\/contacts\/contact-1\/statement"/g) ?? []).length,
    1,
    "one statement link sits next to Still owed",
  );
  assert.ok(
    html.indexOf("Still owed") < html.indexOf('href="/contacts/contact-1/statement"'),
    "the statement link follows Still owed",
  );
  assert.ok(html.includes("INV-0001"));
  assert.ok(html.includes("Part paid"));
  assert.ok(html.includes("3 days late"));
  assert.ok(html.includes('href="/invoices/inv-sent"'));
  assert.ok(html.includes("due 21 Dec"));
  assert.ok(html.includes("Show more"));
  assert.ok(html.includes('href="/contacts/contact-1?moneyPage=2#contact-money"'));
  assert.ok(html.includes("min-h-11"));
  assert.equal(html.includes("shadow-"), false);
  assert.equal(contactMoneyDayWords("2026-12-10"), "Dec 10, 2026");
  assert.equal(contactMoneyHref("contact-1", 2), "/contacts/contact-1?moneyPage=2#contact-money");

  const noPayment = mapContactMoney([invoice({ payments: [] })], { today: TODAY, currency: "USD" });
  assert.equal(noPayment.lastPaymentOn, null);
  const noPaymentHtml = renderToStaticMarkup(
    createElement(ContactMoneyCard, { data: noPayment, contactId: "contact-1" }),
  );
  assert.ok(noPaymentHtml.includes("No payment recorded yet."));
});

test("contact money is below the existing blocks near Time, gated on invoices and session scoped", () => {
  const page = readFileSync("app/(client)/contacts/[id]/page.tsx", "utf8");
  const reader = readFileSync("lib/db/contact-money.ts", "utf8");
  const component = readFileSync("components/client/contacts/ContactMoneyCard.tsx", "utf8");

  assert.match(page, /import \{ getContactMoney \} from "@\/lib\/db\/contact-money"/);
  assert.match(page, /import \{ ContactMoneyCard \} from "@\/components\/client\/contacts\/ContactMoneyCard"/);
  assert.match(page, /page && hasQuotes && showMoney\s*\n\s*\? getContactMoney\(supabase, tenantId, id, \{/);
  assert.match(page, /page\?\.data && hasQuotes && showMoney && contactMoney\?\.ok/);
  assert.ok(
    page.indexOf("</ContactPageBlocks>") < page.indexOf("<ContactMoneyCard"),
    "the Money block renders after the existing blocks",
  );
  assert.ok(
    page.indexOf("<ContactMoneyCard") < page.indexOf("<ContactTimeCard"),
    "the Money block sits beside the Time block",
  );
  assert.match(reader, /\.eq\("tenant_id", tenantId\)/);
  assert.match(reader, /\.eq\("contact_id", contactId\)/);
  assert.equal((reader.match(/\.from\("customer_invoices"\)/g) ?? []).length, 1);
  assert.equal(reader.includes(".rpc("), false, "one small tenant-filtered read, no new RPC");
  assert.match(component, /min-h-11/);
  assert.doesNotMatch(component, /shadow-/);
});

test("a refunded payment lowers Paid and shows one quiet refund line", () => {
  const data = mapContactMoney(
    [
      invoice({
        payments: [
          { amount_cents: 800000, paid_on: "2026-10-04", refunded_at: "2026-11-12T08:00:00.000Z" },
        ],
      }),
    ],
    { today: TODAY, currency: "PHP" },
  );
  assert.equal(data.paidCents, 0, "money that came back is not paid money");
  assert.equal(data.refundedCents, 800000);
  const html = renderToStaticMarkup(createElement(ContactMoneyCard, { data, contactId: "c-1" }));
  assert.ok(html.includes("₱8,000.00 refunded"), "the quiet line shows");
});

test("no refund line when nothing came back", () => {
  const data = mapContactMoney(
    [invoice({ payments: [{ amount_cents: 80000, paid_on: "2026-10-04" }] })],
    { today: TODAY, currency: "PHP" },
  );
  assert.equal(data.refundedCents, 0);
  const html = renderToStaticMarkup(createElement(ContactMoneyCard, { data, contactId: "c-1" }));
  assert.equal(html.includes("refunded"), false);
});
