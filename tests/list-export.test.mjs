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
const { listCustomerInvoices } = await import("@/lib/db/customer-invoices");
const { invoiceLateWindow } = await import("@/lib/invoice-list");
const { getVisitsPage } = await import("@/lib/db/visits");
const { listArchivedDeals } = await import("@/lib/db/opportunity-archive");
const { reportRange } = await import("@/lib/db/reports");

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
let reportCompanyB;
let reportContact;
let reportService;
let invoiceDec;
let invoiceNov;
let invoiceOpen;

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

  const reportCompany = await service
    .from("companies")
    .select("id")
    .eq("tenant_id", tenantA)
    .eq("name", `Beta LLC ${stamp}`)
    .single();
  assert.equal(reportCompany.error, null, String(reportCompany.error));
  reportCompanyB = reportCompany.data.id;
  reportContact = await makeContact(tenantA, `Report Lead ${stamp}`, {
    lifecycle: "lead",
    company_id: reportCompanyB,
    created_at: "2026-12-02T10:00:00.000Z",
  });

  const reportServiceInsert = await service
    .from("services")
    .insert({
      tenant_id: tenantA,
      name: `Report Service ${stamp}`,
      price_cents: 5000,
      length_minutes: 60,
      is_active: true,
      created_at: "2026-12-04T10:00:00.000Z",
    })
    .select("id")
    .single();
  assert.equal(reportServiceInsert.error, null, String(reportServiceInsert.error));
  reportService = reportServiceInsert.data.id;

  const reportInvoices = await service
    .from("customer_invoices")
    .insert([
      {
        tenant_id: tenantA,
        number: `INV-REP-DEC-${stamp}`,
        company_id: reportCompanyB,
        contact_id: reportContact,
        issue_date: "2026-12-05",
        due_date: "2026-12-20",
        total_cents: 30000,
        state: "sent",
        created_at: "2026-12-05T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        number: `INV-REP-NOV-${stamp}`,
        company_id: reportCompanyB,
        contact_id: reportContact,
        issue_date: "2026-11-05",
        due_date: "2026-11-20",
        total_cents: 40000,
        state: "sent",
        created_at: "2026-11-05T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        number: `INV-REP-OPEN-${stamp}`,
        company_id: reportCompanyB,
        contact_id: reportContact,
        issue_date: "2026-12-06",
        due_date: "2026-12-21",
        total_cents: 5000,
        state: "sent",
        created_at: "2026-12-06T10:00:00.000Z",
      },
    ])
    .select("id, number");
  assert.equal(reportInvoices.error, null, String(reportInvoices.error));
  invoiceDec = reportInvoices.data.find((row) => row.number === `INV-REP-DEC-${stamp}`).id;
  invoiceNov = reportInvoices.data.find((row) => row.number === `INV-REP-NOV-${stamp}`).id;
  invoiceOpen = reportInvoices.data.find((row) => row.number === `INV-REP-OPEN-${stamp}`).id;
  const payments = await service.from("customer_invoice_payments").insert([
    {
      tenant_id: tenantA,
      invoice_id: invoiceDec,
      amount_cents: 10000,
      paid_on: "2026-12-10",
      method: "card",
    },
    {
      tenant_id: tenantA,
      invoice_id: invoiceNov,
      amount_cents: 15000,
      paid_on: "2026-11-10",
      method: "cash",
    },
  ]);
  assert.equal(payments.error, null, String(payments.error));

  const visits = await service.from("appointments").insert([
    {
      tenant_id: tenantA,
      contact_id: reportContact,
      service_id: reportService,
      title: "Report visit Dec 1",
      starts_at: "2026-12-05T10:00:00.000Z",
      ends_at: "2026-12-05T11:00:00.000Z",
      status: "completed",
      price_cents: 5000,
      staff_name: "Sam Staff",
    },
    {
      tenant_id: tenantA,
      contact_id: reportContact,
      service_id: reportService,
      title: "Report visit Dec 2",
      starts_at: "2026-12-10T10:00:00.000Z",
      ends_at: "2026-12-10T11:00:00.000Z",
      status: "completed",
      price_cents: 5000,
      staff_name: "Sam Staff",
    },
    {
      tenant_id: tenantA,
      contact_id: reportContact,
      service_id: reportService,
      title: "Report visit Dec 3",
      starts_at: "2026-12-15T10:00:00.000Z",
      ends_at: "2026-12-15T11:00:00.000Z",
      status: "completed",
      price_cents: 5000,
      staff_name: "Sam Staff",
    },
    {
      tenant_id: tenantA,
      contact_id: reportContact,
      service_id: reportService,
      title: "Report visit Nov",
      starts_at: "2026-11-10T10:00:00.000Z",
      ends_at: "2026-11-10T11:00:00.000Z",
      status: "completed",
      price_cents: 5000,
      staff_name: "Sam Staff",
    },
    {
      tenant_id: tenantA,
      contact_id: reportContact,
      service_id: reportService,
      title: "Report visit cancelled",
      starts_at: "2026-12-12T10:00:00.000Z",
      ends_at: "2026-12-12T11:00:00.000Z",
      status: "cancelled",
      price_cents: 5000,
      staff_name: "Sam Staff",
    },
  ]);
  assert.equal(visits.error, null, String(visits.error));

  const archived = await service.from("opportunity_archive").insert([
    {
      tenant_id: tenantA,
      opportunity_id: "00000000-0000-4000-8000-000000000101",
      contact_id: reportContact,
      contact_name: `Report Lead ${stamp}`,
      contact_lifecycle: "won",
      pipeline_id: pipelineA,
      stage_id: openStageA,
      stage_name: openStageNameA,
      title: `Report Won Dec A ${stamp}`,
      value_amount: 1200,
      value_currency_code: "USD",
      expected_close_date: "2026-12-20",
      archived_at: "2026-12-10T10:00:00.000Z",
      row: { created_at: "2026-12-01T10:00:00.000Z" },
    },
    {
      tenant_id: tenantA,
      opportunity_id: "00000000-0000-4000-8000-000000000102",
      contact_id: reportContact,
      contact_name: `Report Lead ${stamp}`,
      contact_lifecycle: "won",
      pipeline_id: pipelineA,
      stage_id: openStageA,
      stage_name: openStageNameA,
      title: `Report Won Dec B ${stamp}`,
      value_amount: 800,
      value_currency_code: "USD",
      expected_close_date: "2026-12-21",
      archived_at: "2026-12-11T10:00:00.000Z",
      row: { created_at: "2026-12-02T10:00:00.000Z" },
    },
    {
      tenant_id: tenantA,
      opportunity_id: "00000000-0000-4000-8000-000000000103",
      contact_id: reportContact,
      contact_name: `Report Lead ${stamp}`,
      contact_lifecycle: "lost",
      pipeline_id: pipelineA,
      stage_id: openStageA,
      stage_name: openStageNameA,
      title: `Report Lost Dec ${stamp}`,
      value_amount: 300,
      value_currency_code: "USD",
      archived_at: "2026-12-12T10:00:00.000Z",
      row: { created_at: "2026-12-03T10:00:00.000Z" },
    },
    {
      tenant_id: tenantA,
      opportunity_id: "00000000-0000-4000-8000-000000000104",
      contact_id: reportContact,
      contact_name: `Report Lead ${stamp}`,
      contact_lifecycle: "won",
      pipeline_id: pipelineA,
      stage_id: openStageA,
      stage_name: openStageNameA,
      title: `Report Won Nov ${stamp}`,
      value_amount: 900,
      value_currency_code: "USD",
      archived_at: "2026-11-12T10:00:00.000Z",
      row: { created_at: "2026-11-01T10:00:00.000Z" },
    },
  ]);
  assert.equal(archived.error, null, String(archived.error));

  const quoteInserts = await service
    .from("quotes")
    .insert([
      {
        tenant_id: tenantA,
        contact_id: reportContact,
        number: `Q-EXP-1-${stamp}`,
        title: `Quote Draft ${stamp}`,
        status: "draft",
        valid_until: "2026-12-31",
        created_at: "2026-12-03T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        contact_id: reportContact,
        number: `Q-EXP-2-${stamp}`,
        title: `Quote Accepted ${stamp}`,
        status: "accepted",
        valid_until: "2026-12-31",
        created_at: "2026-12-04T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        contact_id: reportContact,
        number: `Q-EXP-3-${stamp}`,
        title: `Quote Expired ${stamp}`,
        status: "sent",
        valid_until: "2026-11-30",
        created_at: "2026-12-05T10:00:00.000Z",
      },
      {
        tenant_id: tenantB,
        contact_id: carol,
        number: `Q-EXP-B-${stamp}`,
        title: `Foreign Quote ${stamp}`,
        status: "draft",
        created_at: "2026-12-06T10:00:00.000Z",
      },
    ])
    .select("id, number");
  assert.equal(quoteInserts.error, null, String(quoteInserts.error));
  const quoteLines = await service.from("quote_lines").insert(
    quoteInserts.data
      .filter((row) => row.number.startsWith("Q-EXP-") && !row.number.includes("-B-"))
      .map((row) => ({
        quote_id: row.id,
        description: `Line ${row.number}`,
        quantity: 1,
        unit_price_cents: 12500,
        position: 0,
      })),
  );
  assert.equal(quoteLines.error, null, String(quoteLines.error));

  const services = await service.from("services").insert([
    {
      tenant_id: tenantA,
      name: `Zeta Service ${stamp}`,
      price_cents: 6500,
      length_minutes: 90,
      is_active: true,
      created_at: "2026-12-01T10:00:00.000Z",
    },
    {
      tenant_id: tenantA,
      name: `Alpha Service ${stamp}`,
      price_cents: 0,
      length_minutes: 30,
      is_active: false,
      created_at: "2026-12-02T10:00:00.000Z",
    },
    {
      tenant_id: tenantA,
      name: `Beta Service ${stamp}`,
      price_cents: 2500,
      length_minutes: 60,
      is_active: true,
      created_at: "2026-12-03T10:00:00.000Z",
    },
    {
      tenant_id: tenantB,
      name: `Foreign Service ${stamp}`,
      price_cents: 9900,
      length_minutes: 45,
      is_active: true,
      created_at: "2026-12-05T10:00:00.000Z",
    },
  ]);
  assert.equal(services.error, null, String(services.error));
});

afterAll(async () => {
  for (const tenantId of tenants) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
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
    "Currency",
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
    "USD",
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

test("report-filtered invoices export matches the visible filtered list", async () => {
  const tenantAO = { id: tenantA, timezone: "UTC", currency_code: "USD" };
  const range = reportRange("this_month", TODAY, "UTC");
  const visiblePayments = await listCustomerInvoices(service, tenantA, TODAY, {
    paymentRange: { from: range.from, to: range.to },
  });
  assert.equal(visiblePayments.ok, true, String(visiblePayments.error));
  const payments = rowsOf(
    await readListExport(
      service,
      tenantAO,
      { kind: "invoices", range: "this-month", filter: "payments" },
      { now: NOW },
    ),
  );
  assert.equal(payments.length - 1, visiblePayments.ok ? visiblePayments.data.total : -1);
  assert.equal(payments.length, 2, "headers plus the December payment invoice");
  assert.equal(payments[1][0], `INV-REP-DEC-${stamp}`);
  assert.deepEqual(payments[0], [
    "Number",
    "Customer name",
    "Status",
    "Issue date",
    "Due date",
    "Total",
    "Amount paid",
    "Balance",
    "Currency",
  ]);

  const visibleUnpaid = await listCustomerInvoices(service, tenantA, TODAY, { sentWithBalance: true });
  assert.equal(visibleUnpaid.ok, true, String(visibleUnpaid.error));
  const unpaid = rowsOf(
    await readListExport(
      service,
      tenantAO,
      { kind: "invoices", range: "this-month", filter: "unpaid" },
      { now: NOW },
    ),
  );
  assert.equal(unpaid.length - 1, visibleUnpaid.ok ? visibleUnpaid.data.total : -1);
  assert.equal(unpaid.length - 1, 3, "three sent invoices have a balance");
  assert.deepEqual(unpaid.slice(1).map((row) => row[0]).sort(), [
    `INV-REP-DEC-${stamp}`,
    `INV-REP-NOV-${stamp}`,
    `INV-REP-OPEN-${stamp}`,
  ].sort());
});

test("an age-filtered invoices export keeps the due window and names the file", async () => {
  const tenantAO = { id: tenantA, timezone: "UTC", currency_code: "USD" };
  const window = invoiceLateWindow("late-8-30", TODAY);
  const visible = await listCustomerInvoices(service, tenantA, TODAY, {
    state: "sent",
    sentWithBalance: true,
    overdueBefore: window.dueBefore,
    dueFrom: window.dueFrom,
  });
  assert.equal(visible.ok, true, String(visible.error));

  const result = await readListExport(
    service,
    tenantAO,
    { kind: "invoices", filter: "late-8-30" },
    { now: NOW },
  );
  assert.equal(result.ok, true, String(result.ok ? "" : result.error));
  assert.equal(result.data.filename, "invoices-8-to-30-days-late.csv");
  const rows = rowsOf(result);
  assert.deepEqual(rows[0], [
    "Number",
    "Customer name",
    "Status",
    "Issue date",
    "Due date",
    "Total",
    "Amount paid",
    "Balance",
    "Currency",
  ]);
  const numbers = rows.slice(1).map((row) => row[0]);
  assert.equal(numbers.length, visible.data.total, "same rows as the filtered list");
  assert.equal(numbers.includes(`INV-REP-NOV-${stamp}`), true, "the 26 days late invoice");
  assert.equal(numbers.includes(`INV-REP-DEC-${stamp}`), false, "not an invoice that is not due yet");

  const older = await readListExport(
    service,
    tenantAO,
    { kind: "invoices", filter: "late-over-30" },
    { now: NOW },
  );
  assert.equal(older.ok, true, String(older.ok ? "" : older.error));
  assert.equal(older.data.filename, "invoices-more-than-30-days-late.csv");
  assert.equal(rowsOf(older).length, 1, "headers only when nothing is over 30 days late");

  const recent = await readListExport(
    service,
    tenantAO,
    { kind: "invoices", filter: "late-1-7" },
    { now: NOW },
  );
  assert.equal(recent.ok, true, String(recent.ok ? "" : recent.error));
  assert.equal(recent.data.filename, "invoices-1-to-7-days-late.csv");
});

test("an invoices export follows the list search", async () => {
  const tenantAO = { id: tenantA, timezone: "UTC" };
  const all = rowsOf(
    await readListExport(service, tenantAO, { kind: "invoices", state: "draft" }, { now: NOW }),
  );
  assert.equal(all.length, 3, "headers plus two draft invoices");

  const narrowed = rowsOf(
    await readListExport(
      service,
      tenantAO,
      { kind: "invoices", state: "draft", q: `INV-EXP-A1-${stamp}` },
      { now: NOW },
    ),
  );
  assert.equal(narrowed.length, 2, "headers plus the one invoice the search finds");
  assert.equal(narrowed[1][0], `INV-EXP-A1-${stamp}`);

  const none = rowsOf(
    await readListExport(
      service,
      tenantAO,
      { kind: "invoices", state: "draft", q: "INV-EXP-NOTHING" },
      { now: NOW },
    ),
  );
  assert.equal(none.length, 1, "headers only when the search finds nothing");
});

test("report-filtered visits export matches the visible filtered list", async () => {
  const tenantAO = { id: tenantA, timezone: "UTC", currency_code: "USD" };
  const range = reportRange("this_month", TODAY, "UTC");
  const filter = {
    view: "past",
    staffUserId: null,
    serviceId: reportService,
    q: "",
    reportRange: range,
  };
  const visible = await getVisitsPage(service, tenantA, "UTC", "USD", filter, 1, NOW);
  assert.equal(visible.ok, true, String(visible.error));
  const exported = rowsOf(
    await readListExport(
      service,
      tenantAO,
      { kind: "visits", range: "this-month", status: "completed", service: reportService },
      { now: NOW },
    ),
  );
  assert.deepEqual(exported[0], ["Day and time", "Person", "Service", "Price", "State", "Handled by"]);
  assert.equal(exported.length - 1, visible.ok ? visible.data.totalRows : -1);
  assert.equal(exported.length - 1, 3, "only completed December visits in the range");
  assert.equal(exported.some((row) => row[4] !== "Completed" && row[0] !== "Day and time"), false);

  const normalVisible = await getVisitsPage(
    service,
    tenantA,
    "UTC",
    "USD",
    { view: "past", staffUserId: null, serviceId: reportService, q: "Report" },
    1,
    NOW,
  );
  assert.equal(normalVisible.ok, true, String(normalVisible.error));
  const normalExported = rowsOf(
    await readListExport(
      service,
      tenantAO,
      { kind: "visits", view: "past", service: reportService, q: "Report" },
      { now: NOW },
    ),
  );
  assert.equal(normalExported.length - 1, normalVisible.ok ? normalVisible.data.totalRows : -1);
});

test("report-filtered closed deals export matches the visible filtered list", async () => {
  const tenantAO = { id: tenantA, timezone: "UTC", currency_code: "USD" };
  const range = reportRange("this_month", TODAY, "UTC");
  const visible = await listArchivedDeals(service, tenantA, {
    limit: 50,
    offset: 0,
    lifecycle: "won",
    archivedFrom: range.startIso,
    archivedBefore: range.endIso,
  });
  assert.equal(visible.ok, true, String(visible.error));
  const exported = rowsOf(
    await readListExport(
      service,
      tenantAO,
      { kind: "deals", range: "this-month", outcome: "won" },
      { now: NOW },
    ),
  );
  assert.deepEqual(exported[0], [
    "Title",
    "Stage",
    "Amount",
    "Currency",
    "Contact name",
    "Company name",
    "Expected close date",
    "Created date",
  ]);
  assert.equal(exported.length - 1, visible.ok ? visible.data.total : -1);
  assert.equal(exported.length - 1, 2, "only won deals archived in December");
  assert.deepEqual(exported.slice(1).map((row) => row[0]).sort(), [
    `Report Won Dec A ${stamp}`,
    `Report Won Dec B ${stamp}`,
  ]);
  const row = exported.find((entry) => entry[0] === `Report Won Dec A ${stamp}`);
  assert.equal(row[5], `Beta LLC ${stamp}`);
  assert.equal(row[7], "2026-12-01");
});

test("quotes export keeps columns, filters, sort and tenant scope", async () => {
  const tenantAO = { id: tenantA, timezone: "UTC", currency_code: "USD" };
  const all = rowsOf(await readListExport(service, tenantAO, { kind: "quotes" }, { now: NOW }));
  assert.deepEqual(all[0], [
    "Number",
    "Customer name",
    "Status",
    "Issue date",
    "Expiry date",
    "Total",
    "Currency",
  ]);
  assert.equal(all.length, 4);
  assert.deepEqual(all.slice(1).map((row) => row[0]), [
    `Q-EXP-3-${stamp}`,
    `Q-EXP-2-${stamp}`,
    `Q-EXP-1-${stamp}`,
  ]);
  assert.deepEqual(all[3], [
    `Q-EXP-1-${stamp}`,
    `Report Lead ${stamp}`,
    "Draft",
    "2026-12-03",
    "2026-12-31",
    "125.00",
    "USD",
  ]);

  const accepted = rowsOf(
    await readListExport(service, tenantAO, { kind: "quotes", status: "accepted" }, { now: NOW }),
  );
  assert.deepEqual(accepted.slice(1).map((row) => row[0]), [`Q-EXP-2-${stamp}`]);

  const expired = rowsOf(
    await readListExport(service, tenantAO, { kind: "quotes", status: "expired" }, { now: NOW }),
  );
  assert.deepEqual(expired.slice(1).map((row) => row[0]), [`Q-EXP-3-${stamp}`]);

  const byCompany = rowsOf(
    await readListExport(service, tenantAO, { kind: "quotes", company: reportCompanyB }, { now: NOW }),
  );
  assert.equal(byCompany.length, 4);
  assert.equal(all.some((row) => row[0] === `Q-EXP-B-${stamp}`), false, "another business never leaks in");
});

test("services export keeps columns, sort and tenant scope", async () => {
  const tenantAO = { id: tenantA, timezone: "UTC", currency_code: "USD" };
  const all = rowsOf(await readListExport(service, tenantAO, { kind: "services" }, { now: NOW }));
  assert.deepEqual(all[0], ["Name", "Active", "Price", "Duration", "Created date"]);
  assert.deepEqual(all.slice(1), [
    [`Beta Service ${stamp}`, "Yes", "25.00", "60", "2026-12-03"],
    [`Report Service ${stamp}`, "Yes", "50.00", "60", "2026-12-04"],
    [`Zeta Service ${stamp}`, "Yes", "65.00", "90", "2026-12-01"],
    [`Alpha Service ${stamp}`, "No", "0.00", "30", "2026-12-02"],
  ]);
  assert.equal(all.some((row) => row[0] === `Foreign Service ${stamp}`), false, "another business never leaks in");
});
