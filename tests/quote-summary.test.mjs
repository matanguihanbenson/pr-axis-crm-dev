import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

/**
 * The four-number Quotes strip, its filter links and URL state, the quiet
 * last-chased line, and the exact empty lines.
 */

const { QuoteListSummary } = await import("@/components/client/quotes/QuoteListSummary");
const {
  QUOTE_LIST_EMPTY,
  QUOTE_STRIP,
  QUOTE_STRIP_FILTERS,
  quoteListHref,
  quoteListMonthRange,
  quoteListSummary,
  quoteStripEmptyLine,
  quoteStripHref,
  quoteStripLabel,
} = await import("@/lib/quote-list");
const { QUOTE_CHASE, QUOTE_WAITING, quoteChasedWords, quoteWaitingWords } = await import(
  "@/lib/quotes-words"
);
const { formatMoney } = await import("@/lib/utils/money");

const TODAY = "2026-12-14";
const ZONE = "Asia/Manila";

function summaryTotals(overrides = {}) {
  return {
    quoteCount: 0,
    waitingCount: 0,
    waitingCents: 0,
    acceptedMonthCents: 0,
    declinedExpiredMonthCents: 0,
    draftCents: 0,
    ...overrides,
  };
}

test("the four strip numbers follow their rules with fixtures and business-time months", () => {
  const rows = [
    { status: "sent", totalCents: 10000 },
    { status: "sent", totalCents: 25000 },
    { status: "accepted", totalCents: 50000, answeredAt: "2026-12-14T02:00:00Z" },
    { status: "accepted", totalCents: 7000, answeredAt: "2026-11-30T15:59:00Z" },
    { status: "declined", totalCents: 88000, answeredAt: "2026-12-12T02:00:00Z" },
    { status: "declined", totalCents: 5000, answeredAt: "2026-11-30T15:59:00Z" },
    { status: "expired", totalCents: 77000, validUntil: "2026-12-01" },
    { status: "expired", totalCents: 9000, validUntil: "2026-11-30" },
    { status: "draft", totalCents: 14000 },
    { status: "draft", totalCents: 0 },
  ];
  const summary = quoteListSummary(rows, { today: TODAY, timeZone: ZONE });
  assert.deepEqual(summary, {
    quoteCount: 10,
    waitingCount: 2,
    waitingCents: 35000,
    acceptedMonthCents: 50000,
    declinedExpiredMonthCents: 165000,
    draftCents: 14000,
  });
  assert.deepEqual(quoteListSummary([], { today: TODAY, timeZone: ZONE }), summaryTotals());
});

test("the month bounds use the business timezone and roll the year correctly", () => {
  const december = quoteListMonthRange("2026-12-14", ZONE);
  assert.equal(december.month, "2026-12");
  assert.equal(december.monthStart, "2026-12-01");
  assert.equal(december.monthEnd, "2027-01-01");
  assert.equal(december.startIso, "2026-11-30T16:00:00.000Z");
  assert.equal(december.endIso, "2026-12-31T16:00:00.000Z");
  const january = quoteListMonthRange("2027-01-01", "UTC");
  assert.equal(january.startIso, "2027-01-01T00:00:00.000Z");
  assert.equal(january.endIso, "2027-02-01T00:00:00.000Z");
});

test("the strip shows all four money numbers, including zero values, with no hidden press", () => {
  const html = renderToStaticMarkup(
    createElement(QuoteListSummary, {
      summary: summaryTotals({
        quoteCount: 4,
        waitingCount: 2,
        waitingCents: 35000,
        acceptedMonthCents: 50000,
        declinedExpiredMonthCents: 0,
        draftCents: 14000,
      }),
      currency: "USD",
      hasQuotes: true,
    }),
  );
  for (const item of QUOTE_STRIP) assert.ok(html.includes(item.label), item.label);
  assert.ok(html.includes(formatMoney(350, "USD")));
  assert.ok(html.includes(formatMoney(500, "USD")));
  assert.ok(html.includes(formatMoney(0, "USD")), "a zero number still shows");
  assert.ok(html.includes(formatMoney(140, "USD")));
  assert.equal((html.match(/<a /g) ?? []).length, 4);
  assert.match(html, /rounded-control/);
  assert.match(html, /min-h-11/);
  assert.equal(html.includes("shadow"), false);
});

test("a strip press filters the list and keeps the filter in the URL; a second press clears it", () => {
  const hrefs = Object.fromEntries(
    QUOTE_STRIP_FILTERS.map((filter) => [
      filter,
      quoteStripHref({ filter, active: false, query: "Q-1", companyId: "company-1" }),
    ]),
  );
  assert.equal(hrefs.waiting, "/quotes?status=waiting&q=Q-1&company=company-1");
  assert.equal(hrefs["accepted-month"], "/quotes?status=accepted-month&q=Q-1&company=company-1");
  assert.equal(
    hrefs["declined-expired-month"],
    "/quotes?status=declined-expired-month&q=Q-1&company=company-1",
  );
  assert.equal(hrefs.drafts, "/quotes?status=drafts&q=Q-1&company=company-1");
  assert.equal(
    quoteStripHref({ filter: "drafts", active: true, query: "Q-1", companyId: "company-1" }),
    "/quotes?q=Q-1&company=company-1",
    "pressing the active filter clears it from the URL",
  );
  assert.equal(quoteStripLabel("waiting"), "Waiting for an answer");
  assert.equal(quoteStripLabel("accepted-month"), "Accepted this month");
  assert.equal(quoteStripLabel("declined-expired-month"), "Declined or expired this month");
  assert.equal(quoteStripLabel("drafts"), "Drafts");

  const activeHtml = renderToStaticMarkup(
    createElement(QuoteListSummary, {
      summary: summaryTotals({ quoteCount: 1, waitingCents: 1000 }),
      currency: "USD",
      activeFilter: "waiting",
    }),
  );
  assert.match(activeHtml, /aria-current="true"/);
  assert.match(activeHtml, /href="\/quotes"/, "the active press links to the cleared URL");
  assert.match(activeHtml, /href="\/quotes\?status=accepted-month"/);
  assert.match(activeHtml, /href="\/quotes\?status=declined-expired-month"/);
  assert.match(activeHtml, /href="\/quotes\?status=drafts"/);
});

test("zero numbers still show and each filter has a plain empty line", () => {
  const html = renderToStaticMarkup(
    createElement(QuoteListSummary, {
      summary: summaryTotals(),
      currency: "USD",
      hasQuotes: false,
    }),
  );
  assert.equal((html.match(/<a /g) ?? []).length, 4, "all four presses remain when every number is zero");
  assert.equal((html.match(new RegExp(formatMoney(0, "USD").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) ?? []).length, 4);
  assert.ok(html.includes(QUOTE_LIST_EMPTY.none));
  assert.equal(quoteStripEmptyLine("waiting"), "No quotes are waiting for an answer.");
  assert.equal(quoteStripEmptyLine("accepted-month"), "No quotes were accepted this month.");
  assert.equal(
    quoteStripEmptyLine("declined-expired-month"),
    "No quotes were declined or expired this month.",
  );
  assert.equal(quoteStripEmptyLine("drafts"), "No draft quotes.");
  assert.equal(quoteListHref({ status: "accepted-month", page: 2 }), "/quotes?status=accepted-month&page=2");
});

test("each quote row has waiting text for its state and a quiet last-chased line", () => {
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
    quoteWaitingWords({ ...base, status: "draft", sentAt: null, answeredAt: null }),
    "Not sent",
  );
  assert.equal(
    quoteChasedWords("2026-12-14T04:00:00Z", TODAY, ZONE),
    "Last chased today",
  );
  assert.equal(
    quoteChasedWords("2026-12-13T04:00:00Z", TODAY, ZONE),
    "Last chased Dec 13, 2026",
  );
  assert.equal(QUOTE_WAITING.expired, "Expired");
  assert.equal(QUOTE_CHASE.press, "Chase it");
  assert.equal(QUOTE_CHASE.sameDay, "This quote was already chased today. Try again tomorrow.");
  assert.equal(QUOTE_CHASE.answered, "This quote is already answered. It cannot be chased.");
  assert.equal(QUOTE_CHASE.expired, "This quote has expired. It cannot be chased.");
});

test("the Quotes page reads one tenant-scoped summary, keeps URL filters and shows the chase row controls", () => {
  const page = readFileSync("app/(client)/quotes/page.tsx", "utf8");
  const db = readFileSync("lib/db/quotes.ts", "utf8");
  const list = readFileSync("lib/quote-list.ts", "utf8");
  const button = readFileSync("components/client/quotes/ChaseItButton.tsx", "utf8");
  const summary = readFileSync("components/client/quotes/QuoteListSummary.tsx", "utf8");

  assert.match(page, /listQuoteSummaryRows\(supabase, tenant\.id, today/);
  assert.match(page, /const summary = quoteListSummary\(summaryRows\.data, \{ today, timeZone \}\);/);
  assert.match(page, /Showing:/);
  assert.match(page, /QUOTE_STRIP_FILTERS/);
  assert.match(page, /activeFilter=\{stripFilter\}/);
  assert.match(page, /<ChaseItButton quoteId=\{quote\.id\} \/>/);
  assert.match(page, /quoteChasedWords\(quote\.lastChasedAt, today, timeZone\)/);
  assert.match(page, /quote\.status === "sent"/);
  assert.match(page, /stripEmpty/);
  assert.equal(page.includes('from("quotes")'), false, "the page reads quotes through db readers only");
  assert.match(db, /\.eq\("tenant_id", tenantId\)/);
  assert.match(db, /status === "accepted-month"/);
  assert.match(db, /status === "declined-expired-month"/);
  assert.match(db, /status === "waiting"/);
  assert.match(db, /status === "drafts"/);
  assert.match(db, /last_chased_at/);
  assert.equal(list.includes("supabase"), false, "the summary helper is pure");
  assert.equal(summary.includes("shadow"), false, "the strip has no shadow");
  assert.match(summary, /aria-current/);
  assert.match(button, /type: "loading"/);
  assert.match(button, /QUOTE_CHASE\.chasing/);
  assert.match(button, /await chaseQuoteAction\(quoteId\)/);
  assert.match(button, /role="alert"/);
  assert.match(button, /min-h-11/);
});
