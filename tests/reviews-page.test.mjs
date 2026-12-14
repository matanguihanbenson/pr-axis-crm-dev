import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * The reviews page reader. The app stores two review facts per person: the day
 * the request went out, and whether a review came back. These tests hold the
 * reader to those two facts only.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP reviews page gate: Supabase environment is not set.");
  process.exit(0);
}

const { REVIEW_EMPTY, getReviewsContent, relativeWords, reviewSummary, tabLabel } = await import(
  "@/lib/db/reviews"
);

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const NOW = new Date("2026-12-14T04:00:00Z");
const ZONE = "Asia/Manila";
const ENABLED = ["core_crm", "review_request"];

let tenantA;
let tenantB;
let answered;
let waitingNew;
let waitingOld;
let neverAsked;
let otherAnswered;
let companyId;

async function makeTenant(label) {
  const tenant = await service
    .from("tenants")
    .insert({
      business_name: `Reviews QA ${label} ${stamp}`,
      slug: `reviews-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      timezone: ZONE,
      review_link: "https://g.page/r/reviews-qa",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(tenant.error, null, String(tenant.error));
  return tenant.data.id;
}

beforeAll(async () => {
  tenantA = await makeTenant("a");
  tenantB = await makeTenant("b");

  const company = await service
    .from("companies")
    .insert({ tenant_id: tenantA, name: `Reviews Co ${stamp}` })
    .select("id")
    .single();
  assert.equal(company.error, null, String(company.error));
  companyId = company.data.id;

  const people = await service
    .from("contacts")
    .insert([
      {
        tenant_id: tenantA,
        company_id: companyId,
        name: "Answered Person",
        phone: `+1666${String(stamp).slice(-7)}1`,
        source: "manual",
        lifecycle: "won",
        won_at: "2026-11-01T00:00:00Z",
        custom_fields: {},
        tags: [],
        replied: false,
        booked: true,
        no_show: false,
        review_left: true,
        review_link_sent_at: "2026-12-02T02:00:00Z",
      },
      {
        tenant_id: tenantA,
        name: "Waiting New Person",
        phone: `+1666${String(stamp).slice(-7)}2`,
        source: "manual",
        lifecycle: "won",
        won_at: "2026-11-01T00:00:00Z",
        custom_fields: {},
        tags: [],
        replied: false,
        booked: true,
        no_show: false,
        review_left: false,
        review_link_sent_at: "2026-12-10T02:00:00Z",
      },
      {
        tenant_id: tenantA,
        name: "Waiting Old Person",
        phone: `+1666${String(stamp).slice(-7)}3`,
        source: "manual",
        lifecycle: "won",
        won_at: "2026-10-01T00:00:00Z",
        custom_fields: {},
        tags: [],
        replied: false,
        booked: true,
        no_show: false,
        review_left: false,
        review_link_sent_at: "2026-11-05T02:00:00Z",
      },
      {
        tenant_id: tenantA,
        name: "Never Asked Person",
        phone: `+1666${String(stamp).slice(-7)}4`,
        source: "manual",
        lifecycle: "won",
        won_at: "2026-10-01T00:00:00Z",
        custom_fields: {},
        tags: [],
        replied: false,
        booked: false,
        no_show: false,
        review_left: false,
        review_link_sent_at: null,
      },
      {
        tenant_id: tenantB,
        name: "Other Business Person",
        phone: `+1666${String(stamp).slice(-7)}5`,
        source: "manual",
        lifecycle: "won",
        won_at: "2026-11-01T00:00:00Z",
        custom_fields: {},
        tags: [],
        replied: false,
        booked: false,
        no_show: false,
        review_left: true,
        review_link_sent_at: "2026-12-03T02:00:00Z",
      },
    ])
    .select("id, name");
  assert.equal(people.error, null, String(people.error));
  answered = people.data.find((row) => row.name === "Answered Person").id;
  waitingNew = people.data.find((row) => row.name === "Waiting New Person").id;
  waitingOld = people.data.find((row) => row.name === "Waiting Old Person").id;
  neverAsked = people.data.find((row) => row.name === "Never Asked Person").id;
  otherAnswered = people.data.find((row) => row.name === "Other Business Person").id;
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("tenants").delete().eq("id", tenantId);
  }
});

test("the page reads only this business's reviews", async () => {
  const mine = await getReviewsContent(service, tenantA, "all", ZONE, NOW);
  assert.equal(mine.ok, true, JSON.stringify(mine.error?.detail ?? mine.error));
  assert.deepEqual(
    mine.data.rows.map((row) => row.id),
    [waitingNew, answered, waitingOld],
    "newest request first, and never the person who was never asked",
  );
  assert.equal(mine.data.counts.asked, 3);
  assert.equal(mine.data.rows.some((row) => row.id === otherAnswered), false);

  const theirs = await getReviewsContent(service, tenantB, "all", ZONE, NOW);
  assert.equal(theirs.ok, true);
  assert.deepEqual(theirs.data.rows.map((row) => row.id), [otherAnswered]);
  assert.equal(theirs.data.counts.asked, 1);
});

test("a request marked as answered reads as a review, with its date and words", async () => {
  const page = await getReviewsContent(service, tenantA, "all", ZONE, NOW);
  const row = page.data.rows.find((entry) => entry.id === answered);
  assert.equal(row.answered, true);
  assert.equal(row.name, "Answered Person");
  assert.equal(row.company, `Reviews Co ${stamp}`);
  assert.equal(row.href, `/contacts/${answered}`);
  assert.equal(new Date(row.askedAt).toISOString(), "2026-12-02T02:00:00.000Z");
  assert.equal(row.askedWords, "12 days ago");
  assert.equal("rating" in row, false, "no rating is invented");
  assert.equal("reply" in row, false, "no reply is invented");
});

test("a request with no review lands in the No review tab and the counts agree", async () => {
  const page = await getReviewsContent(service, tenantA, "waiting", ZONE, NOW);
  assert.equal(page.ok, true);
  assert.deepEqual(page.data.rows.map((row) => row.id), [waitingNew, waitingOld]);
  assert.equal(page.data.rows.every((row) => row.answered === false), true);
  assert.equal(page.data.counts.waiting, 2);
  assert.equal(page.data.counts.answered, 1);
  assert.equal(page.data.counts.answered + page.data.counts.waiting, page.data.counts.asked);

  const answeredTab = await getReviewsContent(service, tenantA, "answered", ZONE, NOW);
  assert.deepEqual(answeredTab.data.rows.map((row) => row.id), [answered]);
});

test("the summary is said in words, counts only the rows, and a missing count is zero", async () => {
  const page = await getReviewsContent(service, tenantA, "all", ZONE, NOW);
  assert.equal(page.data.counts.askedThisMonth, 2, "December in the tenant zone");
  assert.equal(page.data.summary, "1 review, 2 asked this month, 2 waiting for an answer.");

  assert.equal(
    reviewSummary({ answered: 0, askedThisMonth: 0, waiting: 0 }),
    "0 reviews, 0 asked this month, 0 waiting for an answer.",
  );
  assert.equal(
    reviewSummary({ answered: 1, askedThisMonth: 1, waiting: 1 }),
    "1 review, 1 asked this month, 1 waiting for an answer.",
  );
  assert.equal(
    reviewSummary({ answered: 3, askedThisMonth: 5, waiting: 2 }),
    "3 reviews, 5 asked this month, 2 waiting for an answer.",
  );
});

test("the asked-but-no-answer list leaves out anyone who has a review", async () => {
  const page = await getReviewsContent(service, tenantA, "all", ZONE, NOW);
  assert.deepEqual(page.data.followUp.map((row) => row.id), [waitingOld, waitingNew], "longest wait first");
  assert.equal(page.data.followUp.some((row) => row.id === answered), false);
  assert.equal(page.data.followUp.some((row) => row.id === neverAsked), false);

  const nothingToDo = await getReviewsContent(service, tenantA, "answered", ZONE, NOW);
  assert.deepEqual(
    nothingToDo.data.rows.map((row) => row.id),
    [answered],
    "the answered tab is empty only when nobody answered",
  );
});

test("no read returns a row from another business, in either direction", async () => {
  const mine = await getReviewsContent(service, tenantA, "all", ZONE, NOW);
  const theirs = await getReviewsContent(service, tenantB, "all", ZONE, NOW);
  const mineIds = new Set([...mine.data.rows, ...mine.data.followUp].map((row) => row.id));
  const theirsIds = new Set([...theirs.data.rows, ...theirs.data.followUp].map((row) => row.id));
  for (const id of theirsIds) assert.equal(mineIds.has(id), false);
  for (const id of mineIds) assert.equal(theirsIds.has(id), false);
  assert.equal(mine.data.rows.some((row) => row.id === neverAsked), false);

  const unknown = await getReviewsContent(service, crypto.randomUUID(), "all", ZONE, NOW);
  assert.equal(unknown.ok, true);
  assert.deepEqual(unknown.data.rows, []);
  assert.equal(unknown.data.counts.asked, 0, "a tenant id that is not mine returns nothing");
});

test("every empty sentence is plain and the words are exact", () => {
  const sentences = Object.values(REVIEW_EMPTY);
  assert.equal(sentences.length, 5);
  for (const sentence of sentences) {
    assert.ok(sentence.endsWith("."), `plain sentence: ${sentence}`);
    assert.ok(!sentence.includes("—"), "no em dash in the empty state");
  }
  assert.equal(tabLabel("all", 12), "All (12)");
  assert.equal(tabLabel("answered", 7), "Left a review (7)");
  assert.equal(tabLabel("waiting", 5), "No review yet (5)");
  assert.equal(relativeWords("2026-12-02T02:00:00Z", NOW), "12 days ago");
  assert.equal(relativeWords("2026-12-14T01:00:00Z", NOW), "Today");
  assert.equal(relativeWords("2026-12-13T01:00:00Z", NOW), "Yesterday");
});

test("the waiting list pages tied request dates in a stable order", async () => {
  const seeded = await service.from("contacts").insert(
    Array.from({ length: 51 }, (_, index) => ({
      tenant_id: tenantB,
      name: `Waiting ${index}`,
      phone: `+12025550${String(index).padStart(3, "0")}`,
      source: "manual",
      review_left: false,
      review_link_sent_at: NOW.toISOString(),
    })),
  ).select("id");
  assert.equal(seeded.error, null);
  const ids = [];
  for (const page of [1, 2]) {
    const result = await getReviewsContent(service, tenantB, "waiting", ZONE, NOW, "requests", page);
    assert.equal(result.ok, true);
    assert.equal(result.data.counts.waiting, 51);
    assert.equal(result.data.followUp.length, page === 1 ? 50 : 1);
    assert.deepEqual(result.data.rows, []);
    ids.push(...result.data.followUp.map(({ id }) => id));
  }
  assert.deepEqual(ids, seeded.data.map(({ id }) => id).sort());
});
