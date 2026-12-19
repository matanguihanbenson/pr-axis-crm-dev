import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  QUOTE_LIST_EMPTY,
  quoteListDateLabel,
  quoteListHref,
  quoteSearchOrFilter,
} from "@/lib/quote-list";

test("quote search matches number, title and resolved contact ids with escapes", () => {
  assert.equal(
    quoteSearchOrFilter("Brake", []),
    "number.ilike.%Brake%,title.ilike.%Brake%",
  );
  assert.equal(
    quoteSearchOrFilter("Brake", ["contact-1", "contact-2"]),
    "number.ilike.%Brake%,title.ilike.%Brake%,contact_id.in.(contact-1,contact-2)",
  );
  assert.equal(
    quoteSearchOrFilter("a,b", []),
    "number.ilike.%a\\,b%,title.ilike.%a\\,b%",
  );
});

test("quote list links keep search, status, company, contact and page", () => {
  assert.equal(quoteListHref({}), "/quotes");
  assert.equal(quoteListHref({ status: "all", query: "  " }), "/quotes");
  assert.equal(quoteListHref({ contactId: "contact-1" }), "/quotes?contact=contact-1");
  assert.equal(
    quoteListHref({ query: "Q-002", status: "sent", companyId: "company-1" }),
    "/quotes?status=sent&q=Q-002&company=company-1",
  );
  assert.equal(
    quoteListHref({ query: "Q-002", status: "sent", companyId: "company-1", contactId: "contact-1" }),
    "/quotes?status=sent&q=Q-002&company=company-1&contact=contact-1",
  );
  assert.equal(
    quoteListHref({ query: "brake", status: "draft", page: 2 }),
    "/quotes?status=draft&q=brake&page=2",
  );
});

test("each quote date shows valid until first, then sent in the business timezone", () => {
  assert.equal(
    quoteListDateLabel({ validUntil: "2026-12-31", sentAt: "2026-12-14T20:00:00Z" }, "Asia/Manila"),
    "Valid until Dec 31, 2026",
  );
  assert.equal(
    quoteListDateLabel({ validUntil: null, sentAt: "2026-12-14T20:00:00Z" }, "Asia/Manila"),
    "Sent Dec 15, 2026",
  );
  assert.equal(
    quoteListDateLabel({ validUntil: null, sentAt: "2026-12-14T20:00:00Z" }, "UTC"),
    "Sent Dec 14, 2026",
  );
  assert.equal(quoteListDateLabel({ validUntil: null, sentAt: null }, "UTC"), "No end date");
  assert.equal(QUOTE_LIST_EMPTY.search, "No quotes match that search.");
  assert.equal(QUOTE_LIST_EMPTY.contact, "No quotes for this contact.");
});

test("the Quotes list uses count, search, status filter, contact links and 44 px targets", () => {
  const page = readFileSync("app/(client)/quotes/page.tsx", "utf8");
  const search = readFileSync("components/client/quotes/QuotesSearch.tsx", "utf8");
  const db = readFileSync("lib/db/quotes.ts", "utf8");
  const exporter = readFileSync("lib/db/list-export.ts", "utf8");

  assert.match(page, /listCountLine\(/);
  assert.match(page, /one: "quote"/);
  assert.match(page, /<QuotesSearch/);
  assert.match(search, /label="Search quotes"/);
  assert.match(search, /placeholder="Quote number, title or contact name"/);
  assert.match(search, /Clear search/);
  assert.match(search, /min-h-11/);
  assert.match(page, /QUOTE_LIST_EMPTY\.search/);
  assert.match(page, /quoteListDateLabel/);
  assert.match(page, /quote\.contactId/);
  assert.match(page, /href=\{`\/contacts\/\$\{quote\.contactId\}`\}/);
  assert.match(page, /rowHref=\{\(quote\) => `\/quotes\/\$\{quote\.id\}`\}/);
  assert.match(page, /min-h-11/);
  assert.match(page, /contact\?: string/);
  assert.match(page, /const contactId = z\.uuid\(\)\.safeParse\(params\.contact\)/);
  assert.match(page, /ContactFilterChip/);
  assert.match(page, /readContactFilterName/);
  assert.match(page, /QUOTE_LIST_EMPTY\.contact/);
  assert.match(page, /<QuotesSearch[^>]*contactId=\{contactId\}/);
  assert.match(search, /contactId\?: string/);
  assert.match(search, /quoteListHref\(\{ query: nextQuery, status, companyId, contactId \}\)/);
  assert.match(db, /\.eq\("contact_id", contactId\)/);
  assert.match(db, /contactId\?: string/);
  assert.match(exporter, /const contactId = z\.uuid\(\)\.safeParse\(params\.contact\)/);
  assert.match(exporter, /contactId,\s*search: params\.q/);
  const chip = readFileSync("components/shared/ContactFilterChip.tsx", "utf8");
  assert.match(chip, /For \{name \?\? "this contact"\}/);
  assert.match(chip, /Clear/);
  assert.match(chip, /min-h-11/);
  assert.doesNotMatch(chip, /shadow-/);
  assert.match(db, /quoteSearchOrFilter/);
  assert.match(db, /\.ilike\("name"/);
  assert.match(db, /contact:contacts\(id, name\)/);
  assert.match(db, /allTotal/);
  assert.match(exporter, /search: params\.q/);
});
