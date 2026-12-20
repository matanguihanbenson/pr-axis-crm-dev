import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

/**
 * The Quotes page strip and waiting lines: totals from the listed quotes, the
 * plain empty line, the muted waiting text for each state, and tenant scope.
 */

const { QuoteListSummary } = await import("@/components/client/quotes/QuoteListSummary");
const { QUOTE_LIST_EMPTY, quoteListSummary } = await import("@/lib/quote-list");
const { QUOTE_WAITING, quoteWaitingWords } = await import("@/lib/quotes-words");
const { formatMoney } = await import("@/lib/utils/money");
const { ARTICLES } = await import("@/lib/guides-content");

const TODAY = "2026-12-14";
const ZONE = "Asia/Manila";

test("the quote list totals count sent waiting quotes and accepted quotes only", () => {
  const rows = [
    { status: "sent", totalCents: 10000 },
    { status: "sent", totalCents: 25000 },
    { status: "accepted", totalCents: 50000 },
    { status: "accepted", totalCents: 0 },
    { status: "draft", totalCents: 99000 },
    { status: "declined", totalCents: 88000 },
    { status: "expired", totalCents: 77000 },
  ];
  const summary = quoteListSummary(rows);
  assert.deepEqual(summary, {
    quoteCount: 7,
    waitingCount: 2,
    waitingCents: 35000,
    acceptedCents: 50000,
  });
  assert.deepEqual(quoteListSummary([]), {
    quoteCount: 0,
    waitingCount: 0,
    waitingCents: 0,
    acceptedCents: 0,
  });
});

test("each quote row has waiting text for its state and no invented state", () => {
  const base = { today: TODAY, timeZone: ZONE };
  assert.equal(
    quoteWaitingWords({
      ...base,
      status: "sent",
      sentAt: "2026-12-10T04:00:00Z",
      answeredAt: null,
    }),
    "Sent 4 days ago",
  );
  assert.equal(
    quoteWaitingWords({
      ...base,
      status: "sent",
      sentAt: "2026-12-13T04:00:00Z",
      answeredAt: null,
    }),
    "Sent 1 day ago",
  );
  assert.equal(
    quoteWaitingWords({
      ...base,
      status: "sent",
      sentAt: "2026-12-14T04:00:00Z",
      answeredAt: null,
    }),
    "Sent today",
  );
  assert.equal(
    quoteWaitingWords({ ...base, status: "draft", sentAt: null, answeredAt: null }),
    "Not sent",
  );
  assert.equal(
    quoteWaitingWords({
      ...base,
      status: "accepted",
      sentAt: "2026-12-01T04:00:00Z",
      answeredAt: "2026-12-14T02:00:00Z",
    }),
    "Accepted Dec 14, 2026",
  );
  assert.equal(
    quoteWaitingWords({
      ...base,
      status: "declined",
      sentAt: "2026-12-01T04:00:00Z",
      answeredAt: "2026-12-12T02:00:00Z",
    }),
    "Declined Dec 12, 2026",
  );
  assert.equal(
    quoteWaitingWords({
      ...base,
      status: "expired",
      sentAt: "2026-11-20T04:00:00Z",
      answeredAt: null,
    }),
    "Expired",
  );
  assert.equal(
    quoteWaitingWords({ ...base, status: "sent", sentAt: null, answeredAt: null }),
    "Sent",
  );
  assert.equal(
    quoteWaitingWords({ ...base, status: "accepted", sentAt: null, answeredAt: null }),
    "Accepted",
  );
  assert.equal(
    quoteWaitingWords({ ...base, status: "declined", sentAt: null, answeredAt: null }),
    "Declined",
  );
  assert.equal(QUOTE_WAITING.notSent, "Not sent");
  assert.equal(QUOTE_WAITING.expired, "Expired");
});

test("the strip shows the three totals formatted as money and the count of waiting quotes", () => {
  const html = renderToStaticMarkup(
    createElement(QuoteListSummary, {
      summary: {
        quoteCount: 4,
        waitingCount: 2,
        waitingCents: 35000,
        acceptedCents: 50000,
      },
      currency: "USD",
      hasQuotes: true,
    }),
  );
  assert.match(html, /Waiting on an answer/);
  assert.ok(html.includes(formatMoney(350, "USD")));
  assert.match(html, /Quotes waiting/);
  assert.match(html, />2</);
  assert.match(html, /Total accepted/);
  assert.ok(html.includes(formatMoney(500, "USD")));
  assert.equal(html.includes(QUOTE_LIST_EMPTY.none), false);
});

test("the strip reads the exact empty line when the business has no quotes", () => {
  assert.equal(QUOTE_LIST_EMPTY.none, "No quotes yet.");
  const html = renderToStaticMarkup(
    createElement(QuoteListSummary, {
      summary: { quoteCount: 0, waitingCount: 0, waitingCents: 0, acceptedCents: 0 },
      currency: "USD",
      hasQuotes: false,
    }),
  );
  assert.ok(html.includes("No quotes yet."));
  assert.equal(html.includes("Waiting on an answer"), false);
  assert.equal(html.includes("Total accepted"), false);

  const defaults = renderToStaticMarkup(
    createElement(QuoteListSummary, {
      summary: { quoteCount: 0, waitingCount: 0, waitingCents: 0, acceptedCents: 0 },
    }),
  );
  assert.ok(defaults.includes("No quotes yet."));
});

test("the Quotes page derives the strip from its tenant-scoped rows and prints the waiting line on every row", () => {
  const page = readFileSync("app/(client)/quotes/page.tsx", "utf8");
  const db = readFileSync("lib/db/quotes.ts", "utf8");
  const list = readFileSync("lib/quote-list.ts", "utf8");

  assert.match(page, /<QuoteListSummary summary=\{summary\} currency=\{currency\} hasQuotes=\{hasQuotes\} \/>/);
  assert.match(page, /const summary = quoteListSummary\(quotes\.data\);/);
  assert.match(page, /const hasQuotes = allTotal > 0;/);
  assert.match(page, /quoteWaitingWords\(\{/);
  assert.match(page, /status === "nudge" && quote\.nudge/);
  assert.match(page, /text-muted[^"]*">\s*\{quoteWaitingWords/);
  assert.match(page, /text-xs font-normal tabular-nums text-muted/);
  assert.equal(page.includes('from("quotes")'), false, "the page reads quotes through listQuotes only");
  assert.match(db, /\.eq\("tenant_id", tenantId\)/);
  assert.match(db, /\.from\("quotes"\)/);
  assert.equal(list.includes("supabase"), false, "the summary helper is pure");
});

test("the Quotes page help article has numbered steps that match the page and no stale lines", () => {
  const article = ARTICLES.find(
    (entry) => entry.topic === "calendar-reviews" && entry.slug === "quotes-page",
  );
  assert.ok(article, "the Quotes page article is missing");
  assert.ok(article.steps.length >= 8, `expected 8+ steps, got ${article.steps.length}`);
  for (const label of [
    "Waiting on an answer",
    "Quotes waiting",
    "Total accepted",
    "No quotes yet.",
    "Not sent",
    "Sent today",
    "Expired",
    "Sent",
    "Accepted",
    "Declined",
    "Valid until",
    "No end date",
    "No quotes match that search.",
  ]) {
    assert.ok(article.labels.includes(label), `help labels missing ${label}`);
  }
  const help = `${article.answer} ${article.steps.map((step) => `${step.text} ${step.see ?? ""}`).join(" ")}`;
  assert.match(help, /Waiting on an answer/);
  assert.match(help, /Quotes waiting/);
  assert.match(help, /Total accepted/);
  assert.match(help, /No quotes yet\./);
  assert.match(help, /Sent 4 days ago/);
  assert.match(help, /Not sent/);
  assert.match(help, /Expired/);
  assert.ok(article.routes.includes("/quotes"));
  assert.ok(article.source.includes("QuoteListSummary.tsx"));
});
