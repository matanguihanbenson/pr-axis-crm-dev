import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

mock.module("server-only", () => ({}));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

const {
  LEAD_SOURCE_COPY,
  LEAD_SOURCE_DEFAULT_PERIOD,
  LEAD_SOURCE_EMPTY,
  LEAD_SOURCE_REPORTS_LINK,
  LEAD_SOURCE_STRIP_TITLE,
  buildLeadSourceSummary,
  leadSourceHref,
  leadSourceShowLimit,
  leadSourceWindow,
  parseLeadSourcePeriod,
} = await import("@/lib/lead-source-summary");
const { getLeadSourceSummary } = await import("@/lib/db/lead-source-summary");
const { LeadSourceSummary } = await import("@/components/client/leads/LeadSourceSummary");

function sampleWindow(period = "30d") {
  return leadSourceWindow(period, "2026-12-24", "Asia/Manila");
}

test("the timezone window and the URL keep the chosen period", () => {
  assert.equal(LEAD_SOURCE_DEFAULT_PERIOD, "30d");
  assert.equal(parseLeadSourcePeriod(undefined), "30d");
  assert.equal(parseLeadSourcePeriod("not-a-period"), "30d");
  assert.equal(parseLeadSourcePeriod("90d"), "90d");

  const week = leadSourceWindow("7d", "2026-12-24", "Asia/Manila");
  assert.equal(week.startIso, "2026-12-17T16:00:00.000Z", "December 18 starts at 4pm UTC in Manila");
  assert.equal(week.endIso, "2026-12-24T16:00:00.000Z", "December 25 starts at 4pm UTC in Manila");
  assert.equal(week.previousEndIso, week.startIso);
  assert.equal(week.previousStartIso, "2026-12-10T16:00:00.000Z");
  assert.equal(
    Date.parse("2026-12-17T16:30:00.000Z") >= Date.parse(week.startIso),
    true,
    "16:30 UTC is December 18 in Manila",
  );
  assert.equal(
    Date.parse("2026-12-17T15:59:00.000Z") >= Date.parse(week.startIso),
    false,
    "15:59 UTC is still December 17 in Manila",
  );

  assert.equal(leadSourceHref({ period: "7d" }), "/leads?period=7d");
  assert.equal(leadSourceHref({ period: "30d" }), "/leads");
  assert.equal(
    leadSourceHref({ period: "90d", tab: "waiting", search: " ana ", source: "form", show: 10 }),
    "/leads?tab=waiting&q=ana&source=form&period=90d&show=10",
  );
  assert.equal(leadSourceShowLimit(undefined), 5);
  assert.equal(leadSourceShowLimit("7"), 10);
});

test("two sources over 30 days give the counts, win rate and average days", () => {
  const summary = buildLeadSourceSummary("30d", sampleWindow(), {
    leads: 9,
    previousLeads: 1,
    won: 3,
    wonDaysTotal: 9,
    sources: [
      { source: "phone", leads: 4, won: 1, wonDaysTotal: 3 },
      { source: "form", leads: 5, won: 2, wonDaysTotal: 6 },
    ],
  });

  assert.equal(summary.leads, 9);
  assert.equal(summary.changeLine, "8 more than the 30 days before");
  assert.equal(summary.won, 3);
  assert.equal(summary.winRateLine, "3 of 9, 33%");
  assert.equal(summary.averageDaysValue, "3 days");
  assert.equal(summary.bestSourceValue, "From a form");
  assert.equal(summary.bestSourceDetail, "2 wins");
  assert.deepEqual(
    summary.rows.map((row) => [row.label, row.leads, row.won, row.winRatePercent]),
    [
      ["From a form", 5, 2, 40],
      ["From a call", 4, 1, 25],
    ],
  );
  assert.equal(summary.totalsLine, "Total: 9 leads, 3 won, 33% win rate.");

  const fewer = buildLeadSourceSummary("30d", sampleWindow(), {
    leads: 2,
    previousLeads: 5,
    won: 0,
    wonDaysTotal: 0,
    sources: [{ source: "form", leads: 2, won: 0, wonDaysTotal: 0 }],
  });
  assert.equal(fewer.changeLine, "3 fewer than the 30 days before");
  assert.equal(
    buildLeadSourceSummary("30d", sampleWindow(), {
      leads: 5,
      previousLeads: 5,
      won: 0,
      wonDaysTotal: 0,
      sources: [],
    }).changeLine,
    "Same as the 30 days before",
  );
  assert.equal(
    buildLeadSourceSummary("all", sampleWindow("all"), {
      leads: 1,
      won: 0,
      sources: [],
    }).changeLine,
    "No earlier period to compare.",
  );
});

test("a tie names both best sources and a period with no wins has plain lines", () => {
  const tie = buildLeadSourceSummary("30d", sampleWindow(), {
    leads: 4,
    previousLeads: 4,
    won: 2,
    wonDaysTotal: 2,
    sources: [
      { source: "phone", leads: 2, won: 1, wonDaysTotal: 1 },
      { source: "form", leads: 2, won: 1, wonDaysTotal: 1 },
    ],
  });
  assert.equal(tie.bestSourceValue, "From a form and From a call");
  assert.equal(tie.bestSourceDetail, "1 win each");
  assert.deepEqual(tie.rows.map((row) => row.label), ["From a form", "From a call"]);

  const leadTieBreak = buildLeadSourceSummary("30d", sampleWindow(), {
    leads: 5,
    previousLeads: 5,
    won: 2,
    wonDaysTotal: 2,
    sources: [
      { source: "phone", leads: 3, won: 1, wonDaysTotal: 1 },
      { source: "form", leads: 2, won: 1, wonDaysTotal: 1 },
    ],
  });
  assert.deepEqual(
    leadTieBreak.rows.map((row) => row.label),
    ["From a call", "From a form"],
    "a win tie falls back to leads",
  );

  const noWins = buildLeadSourceSummary("30d", sampleWindow(), {
    leads: 3,
    previousLeads: 0,
    won: 0,
    wonDaysTotal: 0,
    sources: [{ source: "form", leads: 3, won: 0, wonDaysTotal: 0 }],
  });
  assert.equal(noWins.bestSourceValue, "None");
  assert.equal(noWins.bestSourceDetail, "No wins in this period.");
  assert.equal(noWins.averageDaysValue, "None");
  assert.equal(noWins.winRateLine, "0 of 3, 0%");
});

test("a lead with no source joins the Added by hand row and custom source labels stay named", () => {
  const summary = buildLeadSourceSummary("30d", sampleWindow(), {
    leads: 4,
    previousLeads: 0,
    won: 0,
    sources: [
      { source: null, leads: 1, won: 0 },
      { source: "manual", leads: 1, won: 0 },
      { source: "referral", label: "Referral", leads: 2, won: 0 },
    ],
  });
  const rows = Object.fromEntries(summary.rows.map((row) => [row.label, row.leads]));
  assert.equal(rows["Added by hand"], 2);
  assert.equal(rows.Referral, 2);
});

test("the strip renders the four tiles, source table, totals and period links, and the plain empty line", () => {
  const summary = buildLeadSourceSummary("30d", sampleWindow(), {
    leads: 9,
    previousLeads: 1,
    won: 3,
    wonDaysTotal: 9,
    sources: [
      { source: "form", leads: 5, won: 2, wonDaysTotal: 6 },
      { source: "phone", leads: 4, won: 1, wonDaysTotal: 3 },
    ],
  });
  const html = renderToStaticMarkup(
    createElement(LeadSourceSummary, {
      summary,
      period: "30d",
      showLimit: 5,
      currency: "USD",
      tab: "all",
      page: 1,
      search: "",
      source: "",
    }),
  );
  assert.ok(html.includes(LEAD_SOURCE_STRIP_TITLE));
  for (const label of ["Leads in", "Won", "Best source", "Average days to win"]) {
    assert.ok(html.includes(label), label);
  }
  assert.ok(html.includes("8 more than the 30 days before"));
  assert.ok(html.includes("3 of 9, 33%"));
  assert.ok(html.includes("From a form"));
  assert.ok(html.includes("3 days"));
  for (const header of ["Source", "Leads", "Won", "Win rate"]) {
    assert.ok(html.includes(header), header);
  }
  assert.ok(html.includes("Total: 9 leads, 3 won, 33% win rate."));
  assert.ok(html.includes('href="/leads?period=7d"'));
  assert.ok(html.includes('href="/leads?period=90d"'));
  assert.ok(html.includes('href="/leads?period=all"'));
  assert.match(html, /<table/);
  assert.match(html, /<caption class="sr-only">Leads by source<\/caption>/);
  assert.equal(html.includes("No leads in this period."), false);

  const empty = buildLeadSourceSummary("30d", sampleWindow(), {
    leads: 0,
    previousLeads: 0,
    won: 0,
    wonDaysTotal: 0,
    sources: [],
  });
  const emptyHtml = renderToStaticMarkup(
    createElement(LeadSourceSummary, {
      summary: empty,
      period: "30d",
      showLimit: 5,
      currency: "USD",
    }),
  );
  assert.ok(emptyHtml.includes(LEAD_SOURCE_EMPTY));
  assert.ok(emptyHtml.includes('href="/leads?period=7d"'));
  assert.ok(emptyHtml.includes('href="/leads?period=90d"'));
  assert.ok(emptyHtml.includes('href="/leads?period=all"'));
  assert.equal(emptyHtml.includes("<table"), false);
  assert.equal(emptyHtml.includes("Best source"), false);

  const six = buildLeadSourceSummary("30d", sampleWindow(), {
    leads: 6,
    previousLeads: 0,
    won: 0,
    sources: Array.from({ length: 6 }, (_, index) => ({
      source: `custom-${index}`,
      label: `Source ${index + 1}`,
      leads: 1,
      won: 0,
    })),
  });
  const moreHtml = renderToStaticMarkup(
    createElement(LeadSourceSummary, { summary: six, period: "30d", showLimit: 5, currency: "USD" }),
  );
  assert.ok(moreHtml.includes("Show more"));
  assert.ok(moreHtml.includes('href="/leads?show=10"'));
  assert.equal(moreHtml.includes("Source 6"), false);
});

test("won money sorts the rows, shows cents, and names the best earner only when money was won", () => {
  const summary = buildLeadSourceSummary("90d", sampleWindow("90d"), {
    leads: 6,
    previousLeads: 6,
    won: 3,
    wonDaysTotal: 3,
    sources: [
      { source: "form", leads: 4, won: 2, wonCents: 420000 },
      { source: "booking_page", leads: 1, won: 1, wonCents: 150050 },
      { source: "phone", leads: 1, won: 0, wonCents: 0 },
    ],
  });
  assert.deepEqual(
    summary.rows.map((row) => [row.label, row.leads, row.wonCents]),
    [
      ["From a form", 4, 420000],
      ["From the booking page", 1, 150050],
      ["From a call", 1, 0],
    ],
    "the biggest money comes first, and a lead with no money keeps a zero",
  );
  assert.equal(summary.wonCentsTotal, 570050);

  const html = renderToStaticMarkup(
    createElement(LeadSourceSummary, {
      summary,
      period: "90d",
      showLimit: 5,
      currency: "USD",
    }),
  );
  assert.ok(html.includes("Won money"));
  assert.ok(html.includes("$4,200.00"), "money always shows cents");
  assert.ok(html.includes("$1,500.50"));
  assert.ok(html.includes("$0.00"), "a source with no money won shows $0.00");
  assert.ok(html.includes("Best earner: From a form, $4,200.00."));

  const noMoney = buildLeadSourceSummary("30d", sampleWindow(), {
    leads: 2,
    previousLeads: 2,
    won: 1,
    wonDaysTotal: 1,
    sources: [{ source: "form", leads: 2, won: 1, wonCents: 0 }],
  });
  assert.equal(noMoney.wonCentsTotal, null);
  const noMoneyHtml = renderToStaticMarkup(
    createElement(LeadSourceSummary, { summary: noMoney, period: "30d", showLimit: 5, currency: "USD" }),
  );
  assert.ok(noMoneyHtml.includes("$0.00"));
  assert.equal(noMoneyHtml.includes("Best earner:"), false, "no best earner line without money");
});

test("Reports links to the one block instead of holding a second table", () => {
  const page = readFileSync("app/(client)/reports/page.tsx", "utf8");
  assert.ok(page.includes("LEAD_SOURCE_REPORTS_LINK"));
  assert.ok(page.includes('href={LEAD_SOURCE_REPORTS_LINK.href}'));
  assert.equal(page.includes("LeadSourceSummary"), false, "no second lead table on Reports");
  assert.equal(LEAD_SOURCE_REPORTS_LINK.title, "Leads by source");
  assert.equal(LEAD_SOURCE_REPORTS_LINK.href, "/leads?period=90d");

  const reader = readFileSync("lib/db/lead-source-summary.ts", "utf8");
  assert.ok(reader.includes('from("opportunities")'), "won money comes from the won deals");
  assert.ok(reader.includes('.eq("stage.is_won", true)'));
  assert.equal(reader.includes("for (const row of"), true);
  assert.equal((reader.match(/supabase\s*\.\s*from\(/g) ?? []).length, 1, "one deals read, no read per row");
});

test("the page reads the period from the URL and the old source strip is replaced", () => {
  const page = readFileSync("app/(client)/leads/page.tsx", "utf8");
  const list = readFileSync("components/client/leads/LeadsList.tsx", "utf8");
  assert.match(page, /getLeadSourceSummary\(supabase, tenant\.id, period, day, timeZone\)/);
  assert.match(page, /parseLeadSourcePeriod\(params\.period\)/);
  assert.match(page, /<LeadSourceSummary/);
  assert.match(page, /initialPeriod=\{period\}/);
  assert.match(list, /leadSourceHref\(/);
  assert.equal(list.includes("LeadSourceStrip"), false);
});

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP lead source summary database tests: Supabase environment is not set.");
} else {
  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const db = connectDatabase(databaseUrl);
  const stamp = Date.now();
  const tenants = [];
  let phoneSequence = 0;

  async function makeTenant(label, timezone = "Asia/Manila") {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Lead source QA ${label} ${stamp}`,
        slug: `lead-source-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function addContact(tenantId, input) {
    phoneSequence += 1;
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name: `Source QA ${phoneSequence}`,
        phone: `+1555${String(stamp).slice(-5)}${String(phoneSequence).padStart(3, "0")}`,
        source: input.source ?? "manual",
        lifecycle: input.wonAt ? "won" : "lead",
        created_at: input.createdAt,
        won_at: input.wonAt ?? null,
        deleted_at: input.deletedAt ?? null,
        archived_at: input.archivedAt ?? null,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  beforeAll(async () => {
    const migration = readFileSync(
      "supabase/migrations/20261223340000_lead_source_summary.sql",
      "utf8",
    );
    await db.unsafe(migration);
    await db.unsafe(migration);
    await db.unsafe("notify pgrst, 'reload schema'");
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }, 90_000);

  afterAll(async () => {
    for (const id of tenants) {
      await db`delete from public.audit_log where tenant_id = ${id}`;
      await service.from("tenants").delete().eq("id", id);
    }
    await db.close();
  });

  test("the reader counts two sources over 30 days and leaves other rows out", async () => {
    const tenant = await makeTenant("counts");
    const other = await makeTenant("other", "UTC");
    const day = (offset) => new Date(Date.UTC(2026, 11, 24 + offset, 2)).toISOString();
    const current = [
      { source: "form", createdAt: day(-4), wonAt: day(-2) },
      { source: "form", createdAt: day(-8), wonAt: day(-4) },
      { source: "form", createdAt: day(-3) },
      { source: "form", createdAt: day(-5) },
      { source: "form", createdAt: day(-6) },
      { source: "phone", createdAt: day(-9), wonAt: day(-6) },
      { source: "phone", createdAt: day(-7) },
      { source: "phone", createdAt: day(-8) },
      { source: "phone", createdAt: day(-10) },
    ];
    for (const row of current) await addContact(tenant, row);
    await addContact(tenant, {
      source: "form",
      createdAt: day(-2),
      archivedAt: day(-1),
    });
    await addContact(tenant, {
      source: "phone",
      createdAt: day(-2),
      deletedAt: day(-1),
    });
    await addContact(tenant, { source: "form", createdAt: "2026-11-10T02:00:00.000Z" });
    await addContact(tenant, { source: "form", createdAt: "2026-10-01T02:00:00.000Z" });
    await addContact(other, { source: "form", createdAt: day(-2), wonAt: day(-1) });

    const result = await getLeadSourceSummary(service, tenant, "30d", "2026-12-24", "Asia/Manila");
    assert.equal(result.ok, true, result.ok ? "" : result.error.message);
    if (!result.ok) return;
    const summary = result.data;
    assert.equal(summary.leads, 9);
    assert.equal(summary.won, 3);
    assert.equal(summary.winRateLine, "3 of 9, 33%");
    assert.equal(summary.changeLine, "8 more than the 30 days before");
    assert.equal(summary.averageDaysValue, "3 days");
    assert.equal(summary.bestSourceValue, "From a form");
    assert.equal(summary.bestSourceDetail, "2 wins");
    assert.deepEqual(
      summary.rows.map((row) => ({ label: row.label, leads: row.leads, won: row.won })),
      [
        { label: "From a form", leads: 5, won: 2 },
        { label: "From a call", leads: 4, won: 1 },
      ],
    );
  });

  test("a 16:30 UTC lead lands on the next Manila day and missing sources stay named", async () => {
    const tenant = await makeTenant("boundary");
    await service.from("lead_sources").insert({
      tenant_id: tenant,
      key: "referral",
      label: "Referral",
    });
    await addContact(tenant, {
      source: "form",
      createdAt: "2026-12-17T16:30:00.000Z",
    });
    await addContact(tenant, {
      source: "form",
      createdAt: "2026-12-17T15:59:00.000Z",
    });
    await addContact(tenant, { source: "manual", createdAt: "2026-12-20T02:00:00.000Z" });
    await addContact(tenant, { source: "referral", createdAt: "2026-12-21T02:00:00.000Z" });

    const week = await getLeadSourceSummary(service, tenant, "7d", "2026-12-24", "Asia/Manila");
    assert.equal(week.ok, true, week.ok ? "" : week.error.message);
    if (!week.ok) return;
    assert.equal(week.data.leads, 3, "the 16:30 UTC lead is December 18 in Manila");
    assert.equal(week.data.won, 0);
    assert.equal(week.data.bestSourceValue, "None");
    assert.equal(week.data.bestSourceDetail, "No wins in this period.");
    assert.equal(week.data.averageDaysValue, "None");
    const labels = week.data.rows.map((row) => row.label);
    assert.ok(labels.includes("Added by hand"));
    assert.ok(labels.includes("Referral"));
    assert.ok(labels.includes("From a form"));

    const month = await getLeadSourceSummary(service, tenant, "30d", "2026-12-24", "Asia/Manila");
    assert.equal(month.ok, true);
    if (month.ok) assert.equal(month.data.leads, 4, "the 15:59 UTC lead is in the 30 day window");
  });

  test("a period with no leads returns the plain empty summary", async () => {
    const tenant = await makeTenant("empty");
    await addContact(tenant, { source: "form", createdAt: "2026-01-01T00:00:00.000Z" });
    const result = await getLeadSourceSummary(service, tenant, "30d", "2026-12-24", "Asia/Manila");
    assert.equal(result.ok, true, result.ok ? "" : result.error.message);
    if (!result.ok) return;
    assert.equal(result.data.isEmpty, true);
    assert.equal(result.data.leads, 0);
    assert.deepEqual(result.data.rows, []);
    const html = renderToStaticMarkup(
      createElement(LeadSourceSummary, {
        summary: result.data,
        period: "30d",
        showLimit: 5,
        currency: "USD",
      }),
    );
    assert.ok(html.includes("No leads in this period."));
    assert.ok(html.includes('href="/leads?period=all"'));
  });
}
