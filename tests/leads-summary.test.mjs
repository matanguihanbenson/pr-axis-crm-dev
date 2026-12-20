import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

const { isLeadSourceKey, LEADS_EMPTY, sourceBucket, topLeadSources } = await import(
  "@/lib/db/leads-content"
);

test("the main sources take the top three counts and keep source order on ties", () => {
  const buckets = [
    { key: "hand", count: 2 },
    { key: "booking", count: 4 },
    { key: "message", count: 4 },
    { key: "form", count: 0 },
    { key: "phone", count: 1 },
  ];
  assert.deepEqual(topLeadSources(buckets), [
    { key: "booking", count: 4 },
    { key: "message", count: 4 },
    { key: "hand", count: 2 },
  ]);
  assert.deepEqual(topLeadSources(buckets, 2), [
    { key: "booking", count: 4 },
    { key: "message", count: 4 },
  ]);
});

test("source keys and empty copy use the plain words the Leads page shows", () => {
  assert.equal(isLeadSourceKey("message"), true);
  assert.equal(isLeadSourceKey("hand"), true);
  assert.equal(isLeadSourceKey("anything-else"), false);
  assert.equal(sourceBucket("manual").key, "hand");
  assert.equal(LEADS_EMPTY.search, "No leads match that search.");
  assert.equal(LEADS_EMPTY.source, "No leads came from that source.");
});

test("the Leads page has search, source filter, summary cards and 44 px row links", () => {
  const page = readFileSync("app/(client)/leads/page.tsx", "utf8");
  const list = readFileSync("components/client/leads/LeadsList.tsx", "utf8");
  const band = readFileSync("components/client/leads/LeadsBand.tsx", "utf8");
  const strip = readFileSync("components/client/leads/LeadSourceStrip.tsx", "utf8");

  assert.match(page, /isLeadSourceKey\(params\.source\)/);
  assert.match(page, /\{ search, source \}/);
  assert.match(page, /leadsData\.total/);
  assert.match(page, /withLastTouch\(supabase, tenant\.id, page\.data, timeZone\)/);
  assert.match(list, /label="Search leads"/);
  assert.match(list, /placeholder="Lead name, email or phone"/);
  assert.match(list, /label="Source"/);
  assert.match(list, /row\.sourceLabel/);
  assert.match(list, /row\.addedWords/);
  assert.match(list, /row\.contactHref/);
  assert.match(list, /touch-target inline-flex min-h-11/);
  assert.match(band, /topLeadSources\(band\.buckets, 3\)/);
  assert.match(band, /Not yet followed up/);
  assert.match(band, /Converted · Last 7 days/);
  assert.match(list, /<LeadSourceStrip sources=\{data\.sources\} \/>/);
  assert.match(list, /Last touch \{row\.lastTouchWords\}/);
  assert.match(strip, /LEADS_EMPTY\.sources/);
  assert.match(strip, /source\.label/);
  assert.match(strip, /source\.count/);
});
