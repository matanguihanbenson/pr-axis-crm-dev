import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

const { buildInvoiceHistory } = await import("@/lib/invoice-history");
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
    ["Part paid", "Reminder sent", "Sent"],
  );
  assert.equal(history[0].detail, "$500");
  assert.equal(
    history.some((entry) => /view/i.test(`${entry.key} ${entry.title} ${entry.detail ?? ""}`)),
    false,
    "there is no viewed date on an invoice, so no viewed row is made",
  );
  assert.equal(history.length, 3);
});

test("a refund line names its amount and reason, and the reader sees by you", () => {
  const history = buildInvoiceHistory({
    state: "paid",
    sentAt: "2026-11-12T10:00:00.000Z",
    paidAt: null,
    voidedAt: null,
    dueDate: "2026-11-12",
    currency: "PHP",
    totalCents: 2000000,
    paidByPayments: true,
    currentUserId: "me",
    payments: [
      {
        id: "p1",
        amountCents: 1200000,
        methodWords: "Bank transfer",
        createdAt: "2026-12-03T09:00:00.000Z",
        recordedBy: "me",
      },
      {
        id: "p2",
        amountCents: 800000,
        methodWords: "Cash",
        createdAt: "2026-12-10T09:00:00.000Z",
        recordedBy: "other",
        recordedByName: "Ben Reyes",
        refundedOn: "2026-12-23T09:00:00.000Z",
        refundReason: "Wrong amount",
      },
    ],
    reminders: [
      { id: "r1", stage: "manual", sentAt: "2026-11-19T08:00:00.000Z" },
    ],
  });

  assert.deepEqual(
    history.map((entry) => entry.title),
    ["Refunded", "Part paid", "Part paid", "Reminder sent", "Sent"],
  );
  const refund = history[0];
  assert.match(refund.detail ?? "", /₱8,000/);
  assert.match(refund.detail ?? "", /Wrong amount/);
  const paid = history.find((entry) => entry.key === "payment-p1");
  assert.match(paid?.detail ?? "", /₱12,000/);
  assert.match(paid?.detail ?? "", /by you/);
  const reminder = history.find((entry) => entry.key === "reminder-r1");
  assert.match(reminder?.detail ?? "", /for the November 12 due day/);
  assert.equal(history.some((entry) => /Automatic/.test(entry.detail ?? "")), false);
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
    createElement(InvoiceHistoryCard, {
      invoiceId: "invoice-1",
      state: "draft",
      issueDate: "2026-11-12",
      entries: [],
      timeZone: "UTC",
    }),
  );
  assert.match(emptyHtml, /What happened with this invoice/);
  assert.match(emptyHtml, /Draft/);
  assert.match(emptyHtml, /November 12/);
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
    createElement(InvoiceHistoryCard, {
      invoiceId: "invoice-1",
      state: "sent",
      issueDate: "2026-12-15",
      entries: history,
      timeZone: "UTC",
    }),
  );
  assert.match(html, /Sent/);
  assert.match(html, /December 15/);
  assert.doesNotMatch(html, /Nothing has happened with this invoice yet/);
});

test("the card shows six lines then a link to the full list", () => {
  const entries = Array.from({ length: 11 }, (_, index) => ({
    key: `e${index}`,
    at: `2026-12-${String(20 - index).padStart(2, "0")}T10:00:00.000Z`,
    title: "Sent",
    detail: null,
    tone: "neutral",
  }));
  const html = renderToStaticMarkup(
    createElement(InvoiceHistoryCard, {
      invoiceId: "invoice-1",
      state: "sent",
      issueDate: "2026-12-01",
      entries,
      timeZone: "UTC",
    }),
  );
  assert.equal((html.match(/<li/g) ?? []).length, 6);
  assert.match(html, /See all 11 events/);
  assert.match(html, /href="\/invoices\/invoice-1\/history"/);
});
