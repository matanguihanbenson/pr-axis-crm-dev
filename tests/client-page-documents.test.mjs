import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  CLIENT_DOCUMENTS_PAGE_SIZE,
  CLIENT_PAGE,
  buildClientDocuments,
  clientDocumentsHref,
  clientDocumentsPage,
} from "../lib/client-page.ts";
import { ClientPageView } from "../components/client-page/ClientPageView.tsx";

const TODAY = "2026-12-20";
const TIME_ZONE = "UTC";
const TOKEN = "a".repeat(48);
const QUOTE_TOKEN = "b".repeat(48);
const INVOICE_TOKEN = "c".repeat(48);
const VOID_TOKEN = "d".repeat(48);

let seq = 0;

function quote(overrides = {}) {
  seq += 1;
  return {
    id: `quote-${seq}`,
    number: `Q-${String(seq).padStart(3, "0")}`,
    status: "sent",
    valid_until: "2026-12-31",
    sent_at: "2026-12-18T10:00:00.000Z",
    answer_source: null,
    created_at: `2026-12-${String(10 + (seq % 9)).padStart(2, "0")}T10:00:00.000Z`,
    token: QUOTE_TOKEN,
    lines: [{ quantity: 1, unit_price_cents: 10000 }],
    ...overrides,
  };
}

function invoice(overrides = {}) {
  seq += 1;
  return {
    id: `invoice-${seq}`,
    number: `INV-${String(seq).padStart(3, "0")}`,
    state: "sent",
    issue_date: `2026-12-${String(10 + (seq % 9)).padStart(2, "0")}`,
    total_cents: 15000,
    token: INVOICE_TOKEN,
    payments: [],
    ...overrides,
  };
}

function build(quotes, invoices, page = 1) {
  return buildClientDocuments({
    quotes,
    invoices,
    today: TODAY,
    timeZone: TIME_ZONE,
    token: TOKEN,
    page,
  });
}

function view(documents, overrides = {}) {
  return {
    personName: "Ana",
    businessName: "Acme Studio",
    logoUrl: null,
    currency: "USD",
    timeZone: TIME_ZONE,
    quotes: [],
    invoices: [],
    projects: [],
    documents,
    stillToPayCents: 0,
    ...overrides,
  };
}

test("a draft quote and an unsent invoice never appear, while sent, answered, paid, part paid and void do", () => {
  const draftQuote = quote({
    id: "quote-draft",
    number: "Q-DRAFT",
    status: "draft",
    lines: [{ quantity: 1, unit_price_cents: 99900 }],
  });
  const draftInvoice = invoice({
    id: "invoice-draft",
    number: "INV-DRAFT",
    state: "draft",
    total_cents: 88800,
  });
  const sentQuote = quote({
    id: "quote-sent",
    number: "Q-SENT",
    status: "sent",
    created_at: "2026-12-18T10:00:00.000Z",
    lines: [{ quantity: 2, unit_price_cents: 5000 }],
  });
  const acceptedQuote = quote({
    id: "quote-accepted",
    number: "Q-ACCEPTED",
    status: "accepted",
    created_at: "2026-12-17T10:00:00.000Z",
  });
  const expiredQuote = quote({
    id: "quote-expired",
    number: "Q-EXPIRED",
    status: "sent",
    valid_until: "2026-12-19",
    created_at: "2026-12-16T10:00:00.000Z",
  });
  const partPaidInvoice = invoice({
    id: "invoice-part",
    number: "INV-PART",
    state: "sent",
    issue_date: "2026-12-19",
    total_cents: 20000,
    payments: [{ amount_cents: 5000 }],
  });
  const voidInvoice = invoice({
    id: "invoice-void",
    number: "INV-VOID",
    state: "void",
    issue_date: "2026-12-15",
    total_cents: 40000,
    token: VOID_TOKEN,
  });

  const docs = build(
    [draftQuote, sentQuote, acceptedQuote, expiredQuote],
    [draftInvoice, partPaidInvoice, voidInvoice],
    "10",
  );

  const numbers = docs.rows.map((row) => row.number);
  assert.deepEqual(numbers, ["INV-PART", "Q-SENT", "Q-ACCEPTED", "Q-EXPIRED", "INV-VOID"]);
  assert.equal(numbers.includes("Q-DRAFT"), false);
  assert.equal(numbers.includes("INV-DRAFT"), false);
  assert.equal(
    docs.rows.some((row) => row.amountCents === 99900 || row.amountCents === 88800),
    false,
    "an unsent draft's amount never shows",
  );

  const sent = docs.rows.find((row) => row.number === "Q-SENT");
  assert.equal(sent.kind, "quote");
  assert.equal(sent.amountCents, 10000);
  assert.equal(sent.stateWords, "Sent");
  assert.equal(sent.href, `/q/${QUOTE_TOKEN}`);

  const accepted = docs.rows.find((row) => row.number === "Q-ACCEPTED");
  assert.equal(accepted.stateWords, "Accepted");

  const expired = docs.rows.find((row) => row.number === "Q-EXPIRED");
  assert.equal(expired.stateWords, "Expired");

  const partPaid = docs.rows.find((row) => row.number === "INV-PART");
  assert.equal(partPaid.kind, "invoice");
  assert.equal(partPaid.stateWords, "Part paid");
  assert.equal(partPaid.amountCents, 20000);
  assert.equal(partPaid.href, `/i/${INVOICE_TOKEN}`);

  const voided = docs.rows.find((row) => row.number === "INV-VOID");
  assert.ok(voided, "a void invoice appears on the client page");
  assert.equal(voided.stateWords, "Void");
  assert.equal(voided.amountCents, 40000);
  assert.equal(voided.href, `/i/${VOID_TOKEN}`);
});

test("the list is newest first and Show more reads the next server page", () => {
  const quotes = [
    quote({ number: "Q-1", created_at: "2026-12-01T10:00:00.000Z" }),
    quote({ number: "Q-2", created_at: "2026-12-03T10:00:00.000Z" }),
    quote({ number: "Q-3", created_at: "2026-12-05T10:00:00.000Z" }),
    quote({ number: "Q-4", created_at: "2026-12-07T10:00:00.000Z" }),
  ];
  const invoices = [
    invoice({ number: "INV-1", issue_date: "2026-12-02" }),
    invoice({ number: "INV-2", issue_date: "2026-12-04" }),
    invoice({ number: "INV-3", issue_date: "2026-12-06" }),
    invoice({ number: "INV-4", issue_date: "2026-12-08" }),
  ];

  const first = build(quotes, invoices);
  assert.equal(first.rows.length, CLIENT_DOCUMENTS_PAGE_SIZE);
  assert.equal(first.total, 8);
  assert.equal(first.hasMore, true);
  assert.equal(first.page, 1);
  assert.equal(first.nextHref, clientDocumentsHref(TOKEN, 2));
  assert.ok(first.nextHref.includes("?page=2#quotes-and-invoices"));
  assert.deepEqual(
    first.rows.map((row) => row.number),
    ["INV-4", "Q-4", "INV-3", "Q-3", "INV-2"],
  );

  const second = build(quotes, invoices, "2");
  assert.equal(second.page, 2);
  assert.equal(second.rows.length, 8);
  assert.equal(second.total, 8);
  assert.equal(second.hasMore, false);
  assert.equal(second.nextHref, null);
  assert.deepEqual(
    second.rows.map((row) => row.number),
    ["INV-4", "Q-4", "INV-3", "Q-3", "INV-2", "Q-2", "INV-1", "Q-1"],
  );

  assert.equal(clientDocumentsPage("nope"), 1);
  assert.equal(clientDocumentsPage("2"), 2);
  assert.equal(clientDocumentsPage("999"), 100);
});

test("the empty line shows when only drafts exist, and the void row renders with its public press", () => {
  const draftDocs = build(
    [quote({ number: "Q-DRAFT", status: "draft", lines: [{ quantity: 1, unit_price_cents: 77700 }] })],
    [invoice({ number: "INV-DRAFT", state: "draft", total_cents: 66600 })],
  );
  assert.equal(draftDocs.rows.length, 0);
  assert.equal(draftDocs.hasMore, false);

  const emptyHtml = renderToStaticMarkup(createElement(ClientPageView, { page: view(draftDocs) }));
  assert.ok(emptyHtml.includes(CLIENT_PAGE.documentsTitle));
  assert.ok(emptyHtml.includes("Nothing here yet."));
  assert.equal(emptyHtml.includes("Q-DRAFT"), false);
  assert.equal(emptyHtml.includes("INV-DRAFT"), false);
  assert.equal(emptyHtml.includes("Show more"), false);

  const liveDocs = build(
    [quote({ number: "Q-DRAFT", status: "draft" })],
    [invoice({ number: "INV-VOID", state: "void", token: VOID_TOKEN, total_cents: 12345 })],
  );
  const liveHtml = renderToStaticMarkup(createElement(ClientPageView, { page: view(liveDocs) }));
  assert.ok(liveHtml.includes("INV-VOID"));
  assert.ok(liveHtml.includes("Void"));
  assert.ok(liveHtml.includes(`href="/i/${VOID_TOKEN}"`));
  assert.equal(liveHtml.includes("Q-DRAFT"), false);
  assert.equal(liveHtml.includes("Nothing here yet."), false);
});

test("one batched reader scopes every row to the token's contact and business", () => {
  const reader = readFileSync("lib/db/client-page.ts", "utf8");
  const page = readFileSync("app/c/[token]/page.tsx", "utf8");

  const pageReader = reader.slice(0, reader.indexOf("export async function getClientPageToken"));
  assert.equal(
    (pageReader.match(/\.from\(/g) ?? []).length,
    4,
    "contacts, quotes, invoices and projects only",
  );
  assert.ok(reader.indexOf('.eq("client_token", token)') < reader.indexOf('.from("quotes")'));
  for (const table of ['from("quotes")', 'from("customer_invoices")', 'from("projects")']) {
    const start = reader.indexOf(table);
    const block = reader.slice(start, start + 700);
    assert.ok(block.includes('.eq("tenant_id", tenantId)'), `${table} is scoped to the business`);
    assert.ok(block.includes('.eq("contact_id", contactId)'), `${table} is scoped to the contact`);
  }
  assert.ok(reader.includes("buildClientDocuments"));
  assert.ok(page.includes("getClientPageByToken(admin, token, { page: requestedPage })"));
  assert.ok(page.includes("searchParams"));
});
