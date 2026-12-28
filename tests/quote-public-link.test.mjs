import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));
mock.module("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const { QuoteLinkView, QuoteUnavailable } = await import("@/components/quote/QuoteLinkView");
const { QuoteSheetView } = await import("@/components/quote/QuoteSheetView");
const { BusinessLogo } = await import("@/components/shared/BusinessLogo");
const { quoteSheet } = await import("@/lib/quote-sheet");
const { QUOTE_CUSTOMER } = await import("@/lib/quotes-words");
const { getQuoteByToken, getQuoteLinkToken } = await import("@/lib/db/quote-links");
const { newQuoteToken, quoteLink } = await import("@/lib/mail/quote-send");
const { copyLinkText, QUOTE_CLIENT_LINK } = await import("@/lib/quote-client-link");

const TODAY = "2026-12-20";

const QUOTE_A = {
  id: "quote-a",
  number: "Q-100",
  title: "Fix the front door",
  status: "sent",
  valid_until: "2026-12-31",
  sent_at: "2026-12-19T01:00:00.000Z",
  token_used_at: null,
  answer_source: null,
  created_at: "2026-12-19T01:00:00.000Z",
  decided_at: null,
  note: "Bring the keys.",
  tenant: {
    business_name: "Business A",
    logo_url: "https://cdn.example.test/a-logo.png",
    currency_code: "USD",
    timezone: "Asia/Manila",
  },
  contact: { name: "Client A" },
  lines: [
    { id: "line-a", description: "Door repair", quantity: 1, unit_price_cents: 12000, position: 0 },
  ],
};

const QUOTE_B = {
  id: "quote-b",
  number: "Q-200",
  title: "Other job",
  status: "sent",
  valid_until: "2026-12-31",
  sent_at: "2026-12-19T01:00:00.000Z",
  token_used_at: null,
  answer_source: null,
  created_at: "2026-12-19T01:00:00.000Z",
  decided_at: null,
  note: null,
  tenant: {
    business_name: "Business B",
    logo_url: "https://cdn.example.test/b-logo.png",
    currency_code: "USD",
    timezone: "Asia/Manila",
  },
  contact: { name: "Client B" },
  lines: [
    { id: "line-b", description: "Other repair", quantity: 2, unit_price_cents: 5000, position: 0 },
  ],
};

function fakeQuoteAdmin(rows) {
  const queries = [];
  const admin = {
    from(table) {
      assert.equal(table, "quotes");
      const query = { table, select: "", filters: [], statuses: null };
      queries.push(query);
      return {
        select(columns) {
          query.select = columns;
          return this;
        },
        is(column, value) {
          query.is = [column, value];
          return this;
        },
        eq(column, value) {
          query.filters.push([column, value]);
          return this;
        },
        in(column, values) {
          assert.equal(column, "status");
          query.statuses = values;
          return this;
        },
        async maybeSingle() {
          const tokenFilter = query.filters.find(([column]) => column === "token");
          const idFilter = query.filters.find(([column]) => column === "id");
          const tenantFilter = query.filters.find(([column]) => column === "tenant_id");
          let found = rows;
          if (tokenFilter) found = found.filter((row) => row._token === tokenFilter[1]);
          if (idFilter) found = found.filter((row) => row.id === idFilter[1]);
          if (tenantFilter) found = found.filter((row) => row._tenant_id === tenantFilter[1]);
          if (query.statuses) found = found.filter((row) => query.statuses.includes(row.status));
          if (query.is) found = found.filter((row) => !row.deleted_at);
          return { data: found[0] ?? null, error: null };
        },
      };
    },
  };
  return { admin, queries };
}

test("the public page shows the quote fields, logo and answer choices for an open quote", async () => {
  const { admin } = fakeQuoteAdmin([
    { ...QUOTE_A, _token: "a".repeat(48), _tenant_id: "tenant-a" },
    { ...QUOTE_B, _token: "b".repeat(48), _tenant_id: "tenant-b" },
  ]);
  const view = await getQuoteByToken(admin, "a".repeat(48), TODAY);
  assert.equal(view.ok, true);
  if (!view.ok) return;
  assert.equal(view.data.state, "open");
  assert.equal(view.data.businessName, "Business A");
  assert.equal(view.data.logoUrl, "https://cdn.example.test/a-logo.png");
  assert.equal(view.data.lines.length, 1);
  assert.equal(view.data.lines[0].description, "Door repair");

  const sheet = quoteSheet(view.data);
  assert.ok(sheet);
  assert.equal(sheet.logoUrl, "https://cdn.example.test/a-logo.png");

  const sheetHtml = renderToStaticMarkup(createElement(QuoteSheetView, { sheet }));
  assert.match(sheetHtml, /Business A/);
  assert.match(sheetHtml, /<img[^>]+src="https:\/\/cdn\.example\.test\/a-logo\.png"/);
  assert.match(sheetHtml, /alt="Business A logo"/);
  assert.match(sheetHtml, /Q-100/);
  assert.match(sheetHtml, /Client A/);
  assert.match(sheetHtml, /Door repair/);
  assert.match(sheetHtml, /\$120\.00/);
  assert.match(sheetHtml, /Total/);
  assert.match(sheetHtml, /Dec 31, 2026/);

  const html = renderToStaticMarkup(
    createElement(QuoteLinkView, { token: "a".repeat(48), state: "open", sheet }),
  );
  assert.match(html, /This quote is waiting for your answer\./);
  assert.match(html, /Print or save this quote/);
  assert.match(html, /Business A/);
  assert.match(html, /Q-100/);
  assert.match(html, /Client A/);
  assert.match(html, /Door repair/);
  assert.match(html, /\$120\.00/);
  assert.match(html, /Accept this quote/);
  assert.match(html, /Not this one/);
  assert.equal(/<form\b/.test(html), false);
});

test("an answered or expired link stays readable and shows its own status line", () => {
  const base = {
    state: "used",
    answer: "accepted",
    number: "Q-100",
    title: "Fix the front door",
    businessName: "Business A",
    logoUrl: null,
    currency: "USD",
    personName: "Client A",
    validUntil: "2026-12-31",
    createdAt: "2026-12-19T01:00:00.000Z",
    decidedAt: "2026-12-20T01:00:00.000Z",
    timeZone: "Asia/Manila",
    note: null,
    totalCents: 12000,
    lines: [
      {
        id: "line-a",
        description: "Door repair",
        quantity: 1,
        unitPriceCents: 12000,
        position: 0,
        lineTotalCents: 12000,
      },
    ],
  };
  const usedSheet = quoteSheet(base);
  assert.ok(usedSheet);
  const usedHtml = renderToStaticMarkup(
    createElement(QuoteLinkView, { token: "a".repeat(48), state: "used", sheet: usedSheet }),
  );
  assert.match(usedHtml, /You answered this quote\. The business has your answer\./);
  assert.equal(/Accept this quote|Not this one/.test(usedHtml), false, "no answer buttons after an answer");

  const endedSheet = quoteSheet({ ...base, state: "ended", answer: "expired", decidedAt: null });
  assert.ok(endedSheet);
  const endedHtml = renderToStaticMarkup(
    createElement(QuoteLinkView, { token: "a".repeat(48), state: "ended", sheet: endedSheet }),
  );
  assert.match(endedHtml, /This quote has passed its end date\. Ask the business for a new one\./);
  assert.equal(/Accept this quote|Not this one/.test(endedHtml), false, "no answer buttons on an ended quote");
});

test("a wrong or old token shows one plain unavailable page and never says if a quote exists", async () => {
  const { admin, queries } = fakeQuoteAdmin([
    { ...QUOTE_A, _token: "a".repeat(48), _tenant_id: "tenant-a" },
  ]);
  const wrong = await getQuoteByToken(admin, "0".repeat(48), TODAY);
  assert.equal(wrong.ok, true);
  if (wrong.ok) assert.equal(wrong.data.state, "unknown");
  assert.equal(queries.length, 1);
  assert.deepEqual(queries[0].filters, [["token", "0".repeat(48)]]);
  assert.equal(queries[0].filters.some(([column]) => column === "id"), false);

  const html = renderToStaticMarkup(createElement(QuoteUnavailable));
  assert.equal(QUOTE_CUSTOMER.unavailable, "This quote is no longer available.");
  assert.match(html, /This quote is no longer available\./);
  assert.equal(/not valid|not available right now|does not exist|no quote/i.test(html), false);
});

test("a token loads only its own business rows and the in-app token read stays in the business", async () => {
  const { admin, queries } = fakeQuoteAdmin([
    { ...QUOTE_A, _token: "a".repeat(48), _tenant_id: "tenant-a" },
    { ...QUOTE_B, _token: "b".repeat(48), _tenant_id: "tenant-b" },
  ]);

  const mine = await getQuoteByToken(admin, "b".repeat(48), TODAY);
  assert.equal(mine.ok, true);
  if (!mine.ok) return;
  assert.equal(mine.data.businessName, "Business B");
  assert.equal(mine.data.logoUrl, "https://cdn.example.test/b-logo.png");
  assert.equal(mine.data.personName, "Client B");
  assert.equal(mine.data.lines.length, 1);
  assert.equal(mine.data.lines[0].description, "Other repair");
  assert.equal(mine.data.lines.some((line) => line.description === "Door repair"), false);
  assert.equal(queries.length, 1);
  assert.deepEqual(queries[0].filters, [["token", "b".repeat(48)]]);
  assert.ok(queries[0].select.includes("tenants(business_name, logo_url"));

  let tokenQuery = null;
  const client = {
    from(table) {
      assert.equal(table, "quotes");
      const query = { table, select: "", filters: [] };
      tokenQuery = query;
      return {
        select(columns) {
          query.select = columns;
          return this;
        },
        eq(column, value) {
          query.filters.push([column, value]);
          return this;
        },
        async maybeSingle() {
          return { data: { token: "c".repeat(48) }, error: null };
        },
      };
    },
  };
  const token = await getQuoteLinkToken(client, "tenant-a", "quote-a");
  assert.deepEqual(token, { ok: true, data: "c".repeat(48) });
  assert.equal(tokenQuery.select, "token");
  assert.deepEqual(tokenQuery.filters, [
    ["tenant_id", "tenant-a"],
    ["id", "quote-a"],
  ]);
});

test("the public token is long, random and never the quote id", () => {
  const page = readFileSync("app/q/[token]/page.tsx", "utf8");
  const send = readFileSync("app/(client)/quotes/send.ts", "utf8");
  const migration = readFileSync("supabase/migrations/20261214000800_quote_links.sql", "utf8");
  const uuid = "123e4567-e89b-12d3-a456-426614174000";

  const first = newQuoteToken();
  const second = newQuoteToken();
  assert.match(first, /^[0-9a-f]{48}$/);
  assert.match(second, /^[0-9a-f]{48}$/);
  assert.notEqual(first, second);
  assert.notEqual(first, uuid);
  assert.equal(quoteLink(first, "https://app.example.test/"), `https://app.example.test/q/${first}`);
  assert.equal(quoteLink(first, "https://app.example.test").endsWith(`/q/${first}`), true);
  assert.ok(send.includes("newQuoteToken()"), "the send uses the random token helper");
  assert.equal(send.includes("randomBytes"), false);
  assert.ok(migration.includes("add column if not exists token text"));
  assert.ok(migration.includes("char_length(token) between 32 and 64"));
  assert.ok(migration.includes("create unique index if not exists quotes_token_idx"));
  assert.ok(page.includes("getQuoteByToken(admin, token)"));
  assert.equal(page.includes("tenant_id"), false, "the public page reads by token only");
});

test("the copy client link action has a copied outcome and a plain refusal line", async () => {
  assert.equal(QUOTE_CLIENT_LINK.press, "Copy client link");
  assert.equal(QUOTE_CLIENT_LINK.copied, "Link copied");
  assert.equal(QUOTE_CLIENT_LINK.failed, "The link could not be copied.");

  const copied = [];
  const ok = await copyLinkText("https://app.example.test/q/abc", {
    async writeText(text) {
      copied.push(text);
    },
  });
  assert.equal(ok, true);
  assert.deepEqual(copied, ["https://app.example.test/q/abc"]);

  const refused = await copyLinkText("https://app.example.test/q/abc", {
    async writeText() {
      throw new Error("NotAllowedError");
    },
  });
  assert.equal(refused, false);
  assert.equal(await copyLinkText("x", undefined), false);

  const button = readFileSync("components/client/quotes/CopyClientLinkButton.tsx", "utf8");
  const detail = readFileSync("app/(client)/quotes/[id]/page.tsx", "utf8");
  assert.ok(button.includes("QUOTE_CLIENT_LINK.copied"));
  assert.ok(button.includes("QUOTE_CLIENT_LINK.failed"));
  assert.ok(button.includes("min-h-11"));
  assert.ok(detail.includes("<CopyClientLinkButton value={clientLink} />"));
  assert.ok(detail.includes("quoteLink(linkToken.data)"));
  assert.ok(detail.includes("<MakeInvoiceButton"));
  assert.ok(detail.includes("<CopyQuoteButton"));
  assert.ok(detail.includes('href="/invoices"'));
});

test("the quotes help article covers the client link and answers with no dead links", () => {
  const guides = readFileSync("lib/guides-content.ts", "utf8");
  const start = guides.indexOf('slug: "quotes"');
  const end = guides.indexOf('slug: "quotes-page"', start);
  assert.ok(start > 0 && end > start);
  const article = guides.slice(start, end);
  assert.ok(article.includes("Copy client link"));
  assert.ok(article.includes("Link copied"));
  assert.ok(article.includes("The link could not be copied."));
  assert.ok(article.includes("This quote is waiting for your answer."));
  assert.ok(article.includes("This quote is no longer available."));
  assert.ok(article.includes("Accept this quote"));
  assert.ok(article.includes("Not this one"));
  assert.ok(article.includes("Sending your answer..."));
  assert.ok(article.includes("Your answer was not saved. Try again."));
  assert.ok(article.includes("Thank you. Your answer is with"));
  assert.ok(article.includes('"/q/[token]"'));
  assert.equal(article.includes("The customer opens one link and answers"), false);
});

test("a deleted quote link reads as no longer available, with no amounts or names", async () => {
  const { admin } = fakeQuoteAdmin([
    { ...QUOTE_A, _token: "a".repeat(48), _tenant_id: "tenant-a", deleted_at: null },
    {
      ...QUOTE_A,
      _token: "d".repeat(48),
      _tenant_id: "tenant-a",
      deleted_at: "2026-12-20T02:00:00.000Z",
    },
  ]);

  const live = await getQuoteByToken(admin, "a".repeat(48), TODAY);
  assert.equal(live.ok, true);
  if (!live.ok) return;
  assert.notEqual(live.data.state, "unknown");

  const gone = await getQuoteByToken(admin, "d".repeat(48), TODAY);
  assert.equal(gone.ok, true);
  if (!gone.ok) return;
  assert.equal(gone.data.state, "unknown");

  const page = readFileSync("app/q/[token]/page.tsx", "utf8");
  assert.ok(page.includes("QuoteUnavailable"));
  assert.equal(QUOTE_CUSTOMER.unavailable, "This quote is no longer available.");
  const html = renderToStaticMarkup(createElement(QuoteUnavailable));
  assert.ok(html.includes("This quote is no longer available."));
});
