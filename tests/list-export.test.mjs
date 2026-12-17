import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { parseCsv } from "../lib/utils/csv.ts";

/**
 * The client list export reader by behaviour: every kind is scoped to the
 * tenant argument, and the rows match the screen's search, filters, open-deal
 * rule and sort. The reader gets the service client here, which proves the
 * tenant filter holds even without RLS.
 */

mock.module("server-only", () => ({}));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP list export reader test: Supabase environment is not set.");
  process.exit(0);
}

const { readListExport } = await import("@/lib/db/list-export");
const { todayIn } = await import("@/lib/db/quotes");

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const stamp = Date.now();
const NOW = new Date("2026-12-16T12:00:00.000Z");
const TODAY = todayIn("UTC", NOW);

let tenantA;
let tenantB;
let pipelineA;
let pipelineB;
let openStageA;
let openStageB;
let openStageNameA;

const tenants = [];

async function makeTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `List export QA ${label} ${stamp}`,
      slug: `list-export-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      timezone: "UTC",
      currency_code: "USD",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data.id;
}

async function ensurePipeline(tenantId, label) {
  let pipeline = await service
    .from("pipelines")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("is_default", true)
    .maybeSingle();
  assert.equal(pipeline.error, null, String(pipeline.error));
  if (!pipeline.data) {
    pipeline = await service
      .from("pipelines")
      .insert({ tenant_id: tenantId, name: `Sales ${label}`, is_default: true })
      .select("id")
      .single();
    assert.equal(pipeline.error, null, String(pipeline.error));
  }
  const pipelineId = pipeline.data.id;
  const stages = await service
    .from("pipeline_stages")
    .select("id, name, is_won, is_lost, position")
    .eq("pipeline_id", pipelineId)
    .order("position", { ascending: true });
  assert.equal(stages.error, null, String(stages.error));
  let open = stages.data.find((stage) => !stage.is_won && !stage.is_lost);
  if (!open) {
    const inserted = await service
      .from("pipeline_stages")
      .insert({ tenant_id: tenantId, pipeline_id: pipelineId, name: `Open ${stamp}`, position: 0 })
      .select("id, name, is_won, is_lost")
      .single();
    assert.equal(inserted.error, null, String(inserted.error));
    open = inserted.data;
  }
  return { pipelineId, openStageId: open.id, openStageName: open.name };
}

async function makeCompany(tenantId, name, fields = {}) {
  const { data, error } = await service
    .from("companies")
    .insert({ tenant_id: tenantId, name, ...fields })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

async function makeContact(tenantId, name, fields = {}) {
  const { data, error } = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      source: "manual",
      lifecycle: "lead",
      tags: [],
      ...fields,
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

function rowsOf(result) {
  assert.equal(result.ok, true, result.ok ? "" : `${result.error.code}: ${result.error.message}`);
  assert.equal(result.data.csv.startsWith("\uFEFF"), true);
  return parseCsv(result.data.csv.slice(1));
}

beforeAll(async () => {
  tenantA = await makeTenant("a");
  tenantB = await makeTenant("b");
  const pipeA = await ensurePipeline(tenantA, "a");
  const pipeB = await ensurePipeline(tenantB, "b");
  pipelineA = pipeA.pipelineId;
  pipelineB = pipeB.pipelineId;
  openStageA = pipeA.openStageId;
  openStageB = pipeB.openStageId;
  openStageNameA = pipeA.openStageName;

  const companyA = await makeCompany(tenantA, `Alpha Co ${stamp}`, {
    phone: "+15550001001",
    email: `alpha-${stamp}@example.com`,
    created_at: "2026-12-01T10:00:00.000Z",
  });
  const companyB = await makeCompany(tenantA, `Beta LLC ${stamp}`, {
    phone: "+15550001002",
    email: `beta-${stamp}@example.com`,
    created_at: "2026-12-02T10:00:00.000Z",
  });
  const companyOther = await makeCompany(tenantB, `Gamma Co ${stamp}`, {
    phone: "+15550001003",
    email: `gamma-${stamp}@example.com`,
    created_at: "2026-12-03T10:00:00.000Z",
  });

  const alice = await makeContact(tenantA, `Alice Won ${stamp}`, {
    lifecycle: "won",
    won_at: "2026-12-02T10:00:00.000Z",
    company_id: companyA,
    phone: "+15550002001",
    email: `alice-${stamp}@example.com`,
    tags: ["vip", "repeat"],
    created_at: "2026-12-01T10:00:00.000Z",
    last_activity_at: "2026-12-10T10:00:00.000Z",
  });
  const ben = await makeContact(tenantA, `Ben Won ${stamp}`, {
    lifecycle: "won",
    won_at: "2026-12-03T10:00:00.000Z",
    company_id: companyB,
    phone: "+15550002002",
    email: `ben-${stamp}@example.com`,
    tags: ["other"],
    created_at: "2026-12-02T10:00:00.000Z",
    last_activity_at: "2026-11-01T10:00:00.000Z",
  });
  const zara = await makeContact(tenantA, `Zara Main ${stamp}`, {
    lifecycle: "lead",
    company_id: companyA,
    last_activity_at: "2026-12-15T10:00:00.000Z",
  });
  const leadOnly = await makeContact(tenantA, `Lead Only ${stamp}`, {
    lifecycle: "lead",
    company_id: companyB,
    last_activity_at: "2026-12-15T10:00:00.000Z",
  });
  const carol = await makeContact(tenantB, `Carol Won ${stamp}`, {
    lifecycle: "won",
    won_at: "2026-12-04T10:00:00.000Z",
    company_id: companyOther,
    phone: "+15550002003",
    email: `carol-${stamp}@example.com`,
    tags: ["vip"],
    created_at: "2026-12-03T10:00:00.000Z",
    last_activity_at: "2026-12-12T10:00:00.000Z",
  });
  const dealAlice = await makeContact(tenantA, `Lead Alice ${stamp}`, {
    lifecycle: "lead",
    company_id: companyA,
    last_activity_at: "2026-12-10T10:00:00.000Z",
  });
  const dealBen = await makeContact(tenantA, `Lead Ben ${stamp}`, {
    lifecycle: "lead",
    company_id: companyB,
    last_activity_at: "2026-11-01T10:00:00.000Z",
  });
  const dealCarol = await makeContact(tenantB, `Lead Carol ${stamp}`, {
    lifecycle: "lead",
    company_id: companyOther,
    last_activity_at: "2026-12-12T10:00:00.000Z",
  });

  const deals = await service.from("opportunities").insert([
    {
      tenant_id: tenantA,
      pipeline_id: pipelineA,
      stage_id: openStageA,
      contact_id: dealAlice,
      title: `Alpha Website ${stamp}`,
      next_action: "Follow up",
      value_amount: 1200.5,
      value_currency_code: "USD",
      expected_close_date: "2027-01-15",
      created_at: "2026-12-03T10:00:00.000Z",
    },
    {
      tenant_id: tenantA,
      pipeline_id: pipelineA,
      stage_id: openStageA,
      contact_id: dealBen,
      title: `Beta Follow-up ${stamp}`,
      next_action: "Follow up",
      value_amount: 500,
      value_currency_code: "PHP",
      created_at: "2026-12-04T10:00:00.000Z",
    },
    {
      tenant_id: tenantB,
      pipeline_id: pipelineB,
      stage_id: openStageB,
      contact_id: dealCarol,
      title: `Gamma Deal ${stamp}`,
      next_action: "Follow up",
      value_amount: 700,
      value_currency_code: "USD",
      created_at: "2026-12-06T10:00:00.000Z",
    },
  ]);
  assert.equal(deals.error, null, String(deals.error));
  assert.ok(zara && leadOnly, "fixture contacts exist");

  const invoices = await service.from("customer_invoices").insert([
    {
      tenant_id: tenantA,
      number: `INV-EXP-A1-${stamp}`,
      company_id: companyA,
      contact_id: alice,
      issue_date: "2026-12-05",
      due_date: "2026-12-20",
      total_cents: 12000,
      created_at: "2026-12-05T10:00:00.000Z",
    },
    {
      tenant_id: tenantA,
      number: `INV-EXP-A2-${stamp}`,
      company_id: companyB,
      contact_id: ben,
      issue_date: "2026-12-06",
      due_date: "2026-12-21",
      total_cents: 5000,
      created_at: "2026-12-06T10:00:00.000Z",
    },
    {
      tenant_id: tenantB,
      number: `INV-EXP-B1-${stamp}`,
      company_id: companyOther,
      contact_id: carol,
      issue_date: "2026-12-07",
      due_date: "2026-12-22",
      total_cents: 9900,
      created_at: "2026-12-07T10:00:00.000Z",
    },
  ]);
  assert.equal(invoices.error, null, String(invoices.error));
});

afterAll(async () => {
  for (const tenantId of tenants) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
});

test("contacts export keeps the won list, tenant scope, search, tag and sort", async () => {
  const tenantAO = { id: tenantA, timezone: "UTC" };
  const filtered = rowsOf(
    await readListExport(
      service,
      tenantAO,
      { kind: "contacts", q: "Alice", tag: "vip" },
      { now: NOW },
    ),
  );
  assert.deepEqual(filtered[0], ["Name", "Email", "Phone", "Company", "Tags", "Created date"]);
  assert.equal(filtered.length, 2);
  assert.deepEqual(filtered[1], [
    `Alice Won ${stamp}`,
    `alice-${stamp}@example.com`,
    "'+15550002001",
    `Alpha Co ${stamp}`,
    "vip, repeat",
    "2026-12-01",
  ]);

  const tagged = rowsOf(await readListExport(service, tenantAO, { kind: "contacts", tag: "other" }, { now: NOW }));
  assert.deepEqual(tagged.slice(1).map((row) => row[0]), [`Ben Won ${stamp}`]);

  const all = rowsOf(await readListExport(service, tenantAO, { kind: "contacts" }, { now: NOW }));
  assert.deepEqual(all.slice(1).map((row) => row[0]), [`Alice Won ${stamp}`, `Ben Won ${stamp}`]);
  assert.equal(all.some((row) => row[0].includes("Lead Only")), false, "leads are not on the Contacts screen");

  const other = rowsOf(
    await readListExport(service, { id: tenantB, timezone: "UTC" }, { kind: "contacts" }, { now: NOW }),
  );
  assert.deepEqual(other.slice(1).map((row) => row[0]), [`Carol Won ${stamp}`]);
  assert.equal(other.some((row) => row[0].includes("Alice")), false, "another business never leaks in");
});

test("companies export keeps search, main contact, sort and tenant scope", async () => {
  const tenantAO = { id: tenantA, timezone: "UTC" };
  const search = rowsOf(
    await readListExport(service, tenantAO, { kind: "companies", q: "Alpha" }, { now: NOW }),
  );
  assert.deepEqual(search[0], ["Name", "Main contact name", "Phone", "Email", "Created date"]);
  assert.equal(search.length, 2);
  assert.deepEqual(search[1], [
    `Alpha Co ${stamp}`,
    `Zara Main ${stamp}`,
    "'+15550001001",
    `alpha-${stamp}@example.com`,
    "2026-12-01",
  ]);

  const sorted = rowsOf(
    await readListExport(
      service,
      tenantAO,
      { kind: "companies", sort: "name", dir: "desc" },
      { now: NOW },
    ),
  );
  assert.deepEqual(sorted.slice(1).map((row) => row[0]), [`Beta LLC ${stamp}`, `Alpha Co ${stamp}`]);

  const other = rowsOf(
    await readListExport(service, { id: tenantB, timezone: "UTC" }, { kind: "companies" }, { now: NOW }),
  );
  assert.deepEqual(other.slice(1).map((row) => row[0]), [`Gamma Co ${stamp}`]);
  assert.equal(other.some((row) => row[0].includes("Alpha")), false);
});

test("deals export keeps open pipeline cards, filters, sort and tenant scope", async () => {
  const tenantAO = { id: tenantA, timezone: "UTC" };
  const search = rowsOf(
    await readListExport(service, tenantAO, { kind: "deals", pipeline: pipelineA, q: "Alpha" }, { now: NOW }),
  );
  assert.deepEqual(search[0], [
    "Title",
    "Stage",
    "Amount",
    "Currency",
    "Contact name",
    "Company name",
    "Expected close date",
    "Created date",
  ]);
  assert.equal(search.length, 2);
  assert.deepEqual(search[1], [
    `Alpha Website ${stamp}`,
    openStageNameA,
    "1200.5",
    "USD",
    `Lead Alice ${stamp}`,
    `Alpha Co ${stamp}`,
    "2027-01-15",
    "2026-12-03",
  ]);

  const needs = rowsOf(
    await readListExport(
      service,
      tenantAO,
      { kind: "deals", pipeline: pipelineA, activity: "needs" },
      { now: NOW },
    ),
  );
  assert.deepEqual(needs.slice(1).map((row) => row[0]), [`Beta Follow-up ${stamp}`]);
  assert.equal(needs[1][6], "", "a missing expected close date is left blank");
  assert.equal(needs[1][2], "500");
  assert.equal(needs[1][3], "PHP");

  const sorted = rowsOf(
    await readListExport(
      service,
      tenantAO,
      { kind: "deals", pipeline: pipelineA, sort: "title", dir: "asc" },
      { now: NOW },
    ),
  );
  assert.deepEqual(sorted.slice(1).map((row) => row[0]), [
    `Alpha Website ${stamp}`,
    `Beta Follow-up ${stamp}`,
  ]);

  const other = rowsOf(
    await readListExport(
      service,
      { id: tenantB, timezone: "UTC" },
      { kind: "deals", pipeline: pipelineA },
      { now: NOW },
    ),
  );
  assert.deepEqual(other.slice(1).map((row) => row[0]), [`Gamma Deal ${stamp}`]);
  assert.equal(other.some((row) => row[0].includes("Alpha")), false);
});

test("invoices export keeps state and company filters, amounts and tenant scope", async () => {
  const tenantAO = { id: tenantA, timezone: "UTC" };
  const filtered = rowsOf(
    await readListExport(service, tenantAO, { kind: "invoices", state: "draft" }, { now: NOW }),
  );
  assert.deepEqual(filtered[0], [
    "Number",
    "Customer name",
    "Status",
    "Issue date",
    "Due date",
    "Total",
    "Amount paid",
    "Balance",
  ]);
  assert.equal(filtered.length, 3);
  assert.equal(filtered.some((row) => row[0] === `INV-EXP-B1-${stamp}`), false);
  assert.equal(filtered.some((row) => row[0] === `INV-EXP-A1-${stamp}`), true);

  const companyId = await service
    .from("companies")
    .select("id")
    .eq("tenant_id", tenantA)
    .eq("name", `Alpha Co ${stamp}`)
    .single();
  assert.equal(companyId.error, null, String(companyId.error));
  const byCompany = rowsOf(
    await readListExport(
      service,
      tenantAO,
      { kind: "invoices", company: companyId.data.id },
      { now: NOW },
    ),
  );
  assert.equal(byCompany.length, 2);
  assert.deepEqual(byCompany[1], [
    `INV-EXP-A1-${stamp}`,
    `Alice Won ${stamp}`,
    "Draft",
    "2026-12-05",
    "2026-12-20",
    "120.00",
    "0.00",
    "120.00",
  ]);

  const paid = rowsOf(
    await readListExport(service, tenantAO, { kind: "invoices", state: "paid" }, { now: NOW }),
  );
  assert.equal(paid.length, 1, "headers only when no invoice matches the state");
  assert.equal(paid[0][0], "Number");

  const other = rowsOf(
    await readListExport(service, { id: tenantB, timezone: "UTC" }, { kind: "invoices" }, { now: NOW }),
  );
  assert.deepEqual(other.slice(1).map((row) => row[0]), [`INV-EXP-B1-${stamp}`]);
  assert.equal(other[1][1], `Carol Won ${stamp}`);
  assert.equal(other[1][5], "99.00");
  assert.equal(other[1][7], "99.00");
  assert.equal(TODAY.startsWith("2026-12-"), true);
});
