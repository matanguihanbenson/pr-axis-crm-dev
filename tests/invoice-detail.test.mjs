import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

const { buildInvoiceHistory, INVOICE_HISTORY_LIMIT } = await import("@/lib/invoice-history");
const { INVOICE_DETAIL_EMPTY, invoicePaidByHand } = await import("@/lib/invoice-words");
const { InvoiceHeaderCard } = await import("@/components/client/invoices/InvoiceHeaderCard");
const { InvoiceHistoryCard } = await import("@/components/client/invoices/InvoiceHistoryCard");

const BASE_INVOICE = {
  id: "invoice-1",
  number: "INV-0042",
  state: "sent",
  stateWords: "Sent",
  issueDate: "2026-12-15",
  dueDate: "2026-12-29",
  currency: "USD",
  totalCents: 200000,
  owedCents: 150000,
  overdueDays: null,
  contactId: "contact-1",
  contactName: "Quinn Buyer",
  companyId: "company-1",
  companyName: "Buyer Co",
  quoteId: "quote-1",
  quoteNumber: "Q-001",
  quoteTitle: "Brake work",
};

test("the invoice history is empty until something happens and never invents a viewed row", () => {
  const empty = buildInvoiceHistory({
    state: "draft",
    sentAt: null,
    paidAt: null,
    voidedAt: null,
    currency: "USD",
    payments: [],
    reminders: [],
  });
  assert.deepEqual(empty, []);

  const history = buildInvoiceHistory({
    state: "paid",
    sentAt: "2026-12-15T10:00:00.000Z",
    paidAt: "2026-12-18T12:00:00.000Z",
    voidedAt: null,
    currency: "USD",
    payments: [
      {
        id: "payment-1",
        amountCents: 50000,
        methodWords: "Bank transfer",
        createdAt: "2026-12-17T09:00:00.000Z",
      },
    ],
    reminders: [
      {
        id: "reminder-1",
        stage: "manual",
        sentAt: "2026-12-16T08:00:00.000Z",
      },
    ],
  });

  assert.deepEqual(
    history.map((entry) => entry.title),
    ["Invoice marked paid", "Payment recorded", "Reminder sent", "Invoice sent"],
  );
  assert.equal(history[1].detail, "$500 · Bank transfer");
  assert.equal(
    history.some((entry) => /view/i.test(`${entry.key} ${entry.title} ${entry.detail ?? ""}`)),
    false,
    "there is no viewed date on an invoice, so no viewed row is made",
  );
  assert.ok(history.length <= INVOICE_HISTORY_LIMIT);
});

test("the invoice history keeps the newest entries up to its short limit", () => {
  const history = buildInvoiceHistory(
    {
      state: "sent",
      sentAt: "2026-12-15T10:00:00.000Z",
      paidAt: null,
      voidedAt: null,
      currency: "USD",
      payments: [
        {
          id: "old",
          amountCents: 10000,
          methodWords: "Cash",
          createdAt: "2026-12-15T11:00:00.000Z",
        },
        {
          id: "new",
          amountCents: 20000,
          methodWords: "Card",
          createdAt: "2026-12-17T11:00:00.000Z",
        },
      ],
      reminders: [],
    },
    2,
  );
  assert.equal(history.length, 2);
  assert.equal(history[0].key, "payment-new");
  assert.equal(history[1].key, "payment-old");
});

test("a hand-paid invoice shows the full total as paid, and a part payment shows its sum", () => {
  assert.equal(invoicePaidByHand("paid", 0), true);
  assert.equal(invoicePaidByHand("paid", 1), false);
  assert.equal(invoicePaidByHand("sent", 0), false);
});

test("the invoice header shows the number, status, totals and linked records", () => {
  const html = renderToStaticMarkup(
    createElement(InvoiceHeaderCard, {
      invoice: BASE_INVOICE,
      paidCents: 50000,
      overdueWords: null,
    }),
  );
  assert.match(html, /<h1[^>]*>INV-0042<\/h1>/);
  assert.match(html, /Sent/);
  assert.match(html, /\$2,000\.00/);
  assert.match(html, /\$500\.00/);
  assert.match(html, /\$1,500\.00/);
  assert.match(html, /href="\/contacts\/contact-1"/);
  assert.match(html, /href="\/companies\/company-1"/);
  assert.match(html, /href="\/quotes\/quote-1"/);
  assert.match(html, /Quinn Buyer/);
  assert.match(html, /Buyer Co/);
  assert.match(html, /Q-001/);
  assert.match(html, /Remaining balance/);
});

test("the invoice header has plain empty lines when no linked record is set", () => {
  const html = renderToStaticMarkup(
    createElement(InvoiceHeaderCard, {
      invoice: {
        ...BASE_INVOICE,
        state: "draft",
        stateWords: "Draft",
        contactId: null,
        contactName: null,
        companyId: null,
        companyName: null,
        quoteId: null,
        quoteNumber: null,
        quoteTitle: null,
        owedCents: 200000,
      },
      paidCents: 0,
      overdueWords: null,
    }),
  );
  assert.match(html, new RegExp(INVOICE_DETAIL_EMPTY.contact.replace(".", "\\.")));
  assert.match(html, new RegExp(INVOICE_DETAIL_EMPTY.company.replace(".", "\\.")));
  assert.match(html, new RegExp(INVOICE_DETAIL_EMPTY.quote.replace(".", "\\.")));
  assert.doesNotMatch(html, /\/pipeline\//, "no deal link is invented");
});

test("the history card shows the plain empty line and then the newest entries", () => {
  const emptyHtml = renderToStaticMarkup(
    createElement(InvoiceHistoryCard, { entries: [], timeZone: "UTC" }),
  );
  assert.match(emptyHtml, /Invoice history/);
  assert.match(emptyHtml, new RegExp(INVOICE_DETAIL_EMPTY.history.replace(".", "\\.")));

  const history = buildInvoiceHistory({
    state: "sent",
    sentAt: "2026-12-15T10:00:00.000Z",
    paidAt: null,
    voidedAt: null,
    currency: "USD",
    payments: [],
    reminders: [],
  });
  const html = renderToStaticMarkup(
    createElement(InvoiceHistoryCard, { entries: history, timeZone: "UTC" }),
  );
  assert.match(html, /Invoice sent/);
  assert.doesNotMatch(html, /Nothing has happened with this invoice yet/);
});
