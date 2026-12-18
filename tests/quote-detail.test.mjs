import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

const { buildQuoteHistory, QUOTE_HISTORY_LIMIT } = await import("@/lib/quote-history");
const { QUOTE_DETAIL_EMPTY, QUOTE_STATUS_TONE } = await import("@/lib/quotes-words");
const { QuoteHeaderCard } = await import("@/components/client/quotes/QuoteHeaderCard");
const { QuoteHistoryCard } = await import("@/components/client/quotes/QuoteHistoryCard");

const BASE_QUOTE = {
  number: "Q-0042",
  title: "Brake work",
  status: "sent",
  statusWords: "Sent",
  validUntil: "2026-12-31",
  totalCents: 20000,
  contactId: "contact-1",
  contactName: "Quinn Buyer",
  companyId: "company-1",
  companyName: "Buyer Co",
};

test("the quote history is empty with no dates and lists created, sent and answered newest first", () => {
  const empty = buildQuoteHistory({
    status: "draft",
    createdAt: "",
    sentAt: null,
    answeredAt: null,
    answerSource: null,
  });
  assert.deepEqual(empty, []);

  const history = buildQuoteHistory({
    status: "accepted",
    createdAt: "2026-12-14T01:00:00.000Z",
    sentAt: "2026-12-15T02:00:00.000Z",
    answeredAt: "2026-12-16T03:00:00.000Z",
    answerSource: "customer",
  });
  assert.deepEqual(
    history.map((entry) => entry.title),
    ["Quote accepted", "Quote sent", "Quote created"],
  );
  assert.equal(history[0].detail, "The customer answered this quote.");
  assert.equal(
    history.some((entry) => /view|expired/i.test(`${entry.key} ${entry.title}`)),
    false,
    "no viewed or expired row is made without a stored date",
  );

  const declined = buildQuoteHistory({
    status: "declined",
    createdAt: "2026-12-14T01:00:00.000Z",
    sentAt: null,
    answeredAt: "2026-12-16T03:00:00.000Z",
    answerSource: "owner",
  });
  assert.equal(declined[0].title, "Quote declined");
  assert.equal(declined[0].detail, "You answered this quote.");
  assert.equal(declined[0].tone, "danger");
});

test("the quote history keeps the newest entries up to its short limit", () => {
  const history = buildQuoteHistory(
    {
      status: "accepted",
      createdAt: "2026-12-14T01:00:00.000Z",
      sentAt: "2026-12-15T02:00:00.000Z",
      answeredAt: "2026-12-16T03:00:00.000Z",
      answerSource: "owner",
    },
    2,
  );
  assert.equal(history.length, 2);
  assert.equal(history[0].key, "accepted");
  assert.equal(history[1].key, "sent");
  assert.ok(history.length <= QUOTE_HISTORY_LIMIT);
});

test("the quote status tones match the quote list", () => {
  assert.equal(QUOTE_STATUS_TONE.accepted, "ok");
  assert.equal(QUOTE_STATUS_TONE.declined, "danger");
  assert.equal(QUOTE_STATUS_TONE.expired, "warn");
  assert.equal(QUOTE_STATUS_TONE.draft, "neutral");
});

test("the quote header shows the number, status, total and linked records", () => {
  const html = renderToStaticMarkup(
    createElement(QuoteHeaderCard, { quote: BASE_QUOTE, currency: "USD" }),
  );
  assert.match(html, /<h1[^>]*>Q-0042<\/h1>/);
  assert.match(html, /Brake work/);
  assert.match(html, /Sent/);
  assert.match(html, /\$200\.00/);
  assert.match(html, /Valid until Dec 31, 2026/);
  assert.match(html, /href="\/contacts\/contact-1"/);
  assert.match(html, /href="\/companies\/company-1"/);
  assert.match(html, /Quinn Buyer/);
  assert.match(html, /Buyer Co/);
  assert.match(html, /Total/);
});

test("the quote header has plain empty lines when no linked record is set", () => {
  const html = renderToStaticMarkup(
    createElement(QuoteHeaderCard, {
      quote: {
        ...BASE_QUOTE,
        status: "draft",
        statusWords: "Draft",
        contactId: null,
        contactName: null,
        companyId: null,
        companyName: null,
      },
      currency: "USD",
    }),
  );
  assert.match(html, /No contact linked yet\./);
  assert.match(html, /No company linked yet\./);
  assert.doesNotMatch(html, /\/pipeline\//, "no deal link is invented");
  assert.equal(QUOTE_DETAIL_EMPTY.history, "Nothing has happened with this quote yet.");
});

test("the quote history card shows the plain empty line and then the entries", () => {
  const emptyHtml = renderToStaticMarkup(
    createElement(QuoteHistoryCard, { entries: [], timeZone: "UTC" }),
  );
  assert.match(emptyHtml, /Quote history/);
  assert.match(emptyHtml, /Nothing has happened with this quote yet\./);

  const history = buildQuoteHistory({
    status: "sent",
    createdAt: "2026-12-14T01:00:00.000Z",
    sentAt: "2026-12-15T02:00:00.000Z",
    answeredAt: null,
    answerSource: null,
  });
  const html = renderToStaticMarkup(
    createElement(QuoteHistoryCard, { entries: history, timeZone: "UTC" }),
  );
  assert.match(html, /Quote sent/);
  assert.match(html, /Quote created/);
  assert.doesNotMatch(html, /Nothing has happened with this quote yet/);
});
