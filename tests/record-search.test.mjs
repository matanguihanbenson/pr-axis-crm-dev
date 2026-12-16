import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

/**
 * The global record search reads only the signed-in business's records, finds
 * every requested record type in its own group with a working record link,
 * enforces the two-character minimum and the per-group cap, hides deleted,
 * archived, foreign and plan-disabled records, and uses the exact empty line.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP record search test: Supabase environment is not set.");
} else {
  mock.module("server-only", () => ({}));

  const { searchBusinessRecords } = await import("@/lib/db/record-search");
  const {
    RECORD_SEARCH_EMPTY,
    RECORD_SEARCH_GROUP_LIMIT,
    RECORD_SEARCH_MIN,
  } = await import("@/lib/record-search");
  const { featureKey } = await import("@/lib/modules");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const unique = randomUUID().replace(/-/g, "").slice(0, 12);
  const phoneToken = String(1000000 + Math.floor(Math.random() * 8999999));
  const fullFeatures = [
    featureKey("core_crm", "contacts"),
    featureKey("core_crm", "pipeline"),
    featureKey("core_crm", "quotes"),
    featureKey("core_crm", "services"),
  ];

  let tenantA;
  let tenantB;
  let contactNameId;
  let contactEmailId;
  let contactPhoneId;
  let invoiceCustomerId;
  let companyId;
  let billCompanyId;
  let dealId;
  let quoteId;
  let serviceId;
  let invoiceContactId;
  let invoiceCompanyId;

  function token() {
    return randomUUID().replace(/-/g, "").repeat(2);
  }

  async function makeTenant(label) {
    const row = await service
      .from("tenants")
      .insert({
        business_name: `Record Search QA ${label} ${unique}`,
        slug: `record-search-qa-${label}-${unique}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        timezone: "UTC",
        currency_code: "USD",
        a2p_status: "not_required",
      })
      .select("id")
      .single();
    assert.equal(row.error, null, String(row.error));
    return row.data.id;
  }

  async function insertOne(table, values) {
    const row = await service.from(table).insert(values).select("id").single();
    assert.equal(row.error, null, String(row.error));
    return row.data.id;
  }

  async function makeInvoice(tenantId, { suffix, ...values }) {
    return insertOne("customer_invoices", {
      tenant_id: tenantId,
      company_id: null,
      contact_id: null,
      quote_id: null,
      number: `INV-${unique}-${suffix}`,
      issue_date: "2026-12-01",
      due_date: "2026-12-10",
      state: "draft",
      total_cents: 0,
      currency: "USD",
      token: token(),
      ...values,
    });
  }

  async function read(tenantId, query, features = fullFeatures) {
    const result = await searchBusinessRecords(service, tenantId, query, features);
    assert.equal(result.ok, true, JSON.stringify(result));
    return result.data;
  }

  function group(data, key) {
    return data.groups.find((entry) => entry.key === key);
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");

    companyId = await insertOne("companies", {
      tenant_id: tenantA,
      name: `Company ${unique}`,
    });
    billCompanyId = await insertOne("companies", {
      tenant_id: tenantA,
      name: `Bill Co ${unique}`,
    });
    await insertOne("companies", {
      tenant_id: tenantB,
      name: `Other Business Co ${unique}`,
    });

    contactNameId = await insertOne("contacts", {
      tenant_id: tenantA,
      name: `Name ${unique}`,
      email: `nina.${unique}@example.com`,
      phone: "+15550000001",
      lifecycle: "won", won_at: "2026-12-01T00:00:00.000Z",
    });
    contactEmailId = await insertOne("contacts", {
      tenant_id: tenantA,
      name: "Email Person",
      email: `mail${unique}@example.com`,
      phone: "+15550000002",
      lifecycle: "won", won_at: "2026-12-01T00:00:00.000Z",
    });
    contactPhoneId = await insertOne("contacts", {
      tenant_id: tenantA,
      name: "Phone Person",
      email: "phone@example.com",
      phone: `+1${phoneToken}`,
      lifecycle: "won", won_at: "2026-12-01T00:00:00.000Z",
    });
    invoiceCustomerId = await insertOne("contacts", {
      tenant_id: tenantA,
      name: `Invoice Customer ${unique}`,
      email: `invoice.${unique}@example.com`,
      phone: "+15550000003",
      lifecycle: "won", won_at: "2026-12-01T00:00:00.000Z",
    });
    await insertOne("contacts", {
      tenant_id: tenantB,
      name: `Other Business ${unique}`,
      email: `other.${unique}@example.com`,
      phone: "+15550000004",
      lifecycle: "won", won_at: "2026-12-01T00:00:00.000Z",
    });

    const pipeline = await service
      .from("pipelines")
      .select("id")
      .eq("tenant_id", tenantA)
      .eq("is_default", true)
      .maybeSingle();
    assert.equal(pipeline.error, null, String(pipeline.error));
    let pipelineId = pipeline.data?.id;
    if (!pipelineId) {
      pipelineId = await insertOne("pipelines", {
        tenant_id: tenantA,
        name: "Sales",
        is_default: true,
      });
    }
    const stageId = await insertOne("pipeline_stages", {
      tenant_id: tenantA,
      pipeline_id: pipelineId,
      name: `Stage ${unique}`,
      position: 0,
    });
    dealId = await insertOne("opportunities", {
      tenant_id: tenantA,
      pipeline_id: pipelineId,
      stage_id: stageId,
      contact_id: contactNameId,
      next_action: "None",
      title: `Deal ${unique}`,
    });

    quoteId = await insertOne("quotes", {
      tenant_id: tenantA,
      contact_id: contactNameId,
      number: `Q-${unique}`,
      title: `Quote ${unique}`,
      status: "draft",
    });

    serviceId = await insertOne("services", {
      tenant_id: tenantA,
      name: `Service ${unique}`,
      is_active: true,
    });

    invoiceContactId = await makeInvoice(tenantA, {
      suffix: "1",
      contact_id: invoiceCustomerId,
    });
    invoiceCompanyId = await makeInvoice(tenantA, {
      suffix: "2",
      company_id: billCompanyId,
    });

    const hiddenContact = await insertOne("contacts", {
      tenant_id: tenantA,
      name: `Hidden Deleted ${unique}`,
      lifecycle: "won", won_at: "2026-12-01T00:00:00.000Z",
    });
    const archivedContact = await insertOne("contacts", {
      tenant_id: tenantA,
      name: `Hidden Archived ${unique}`,
      lifecycle: "won", won_at: "2026-12-01T00:00:00.000Z",
    });
    await service
      .from("contacts")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", hiddenContact);
    await service
      .from("contacts")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", archivedContact);

    const archivedCompany = await insertOne("companies", {
      tenant_id: tenantA,
      name: `Hidden Co ${unique}`,
    });
    await service
      .from("companies")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", archivedCompany);

    const deletedDeal = await insertOne("opportunities", {
      tenant_id: tenantA,
      pipeline_id: pipelineId,
      stage_id: stageId,
      contact_id: contactNameId,
      next_action: "None",
      title: `Hidden Deal ${unique}`,
    });
    const archivedDeal = await insertOne("opportunities", {
      tenant_id: tenantA,
      pipeline_id: pipelineId,
      stage_id: stageId,
      contact_id: contactNameId,
      next_action: "None",
      title: `Hidden Archived Deal ${unique}`,
    });
    await service
      .from("opportunities")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", deletedDeal);
    await service
      .from("opportunities")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", archivedDeal);
  });

  afterAll(async () => {
    for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
      await service.from("audit_log").delete().eq("tenant_id", tenantId);
      await service.from("tenants").delete().eq("id", tenantId);
    }
  });

  test("each record type appears in its own group with a record link", async () => {
    const byName = await read(tenantA, `Name ${unique}`);
    const nameGroup = group(byName, "contacts");
    assert.ok(nameGroup);
    assert.equal(nameGroup.label, "Contacts");
    assert.ok(nameGroup.items.some((item) => item.id === contactNameId));
    assert.equal(nameGroup.items.find((item) => item.id === contactNameId)?.href, `/contacts/${contactNameId}`);

    const byEmail = await read(tenantA, `mail${unique}@example.com`);
    assert.ok(group(byEmail, "contacts")?.items.some((item) => item.id === contactEmailId));

    const byPhone = await read(tenantA, phoneToken);
    assert.ok(group(byPhone, "contacts")?.items.some((item) => item.id === contactPhoneId));

    const byCompany = await read(tenantA, `Company ${unique}`);
    const companyGroup = group(byCompany, "companies");
    assert.equal(companyGroup?.items.find((item) => item.id === companyId)?.href, `/companies/${companyId}`);

    const byDeal = await read(tenantA, `Deal ${unique}`);
    const dealGroup = group(byDeal, "deals");
    assert.equal(dealGroup?.items.find((item) => item.id === dealId)?.href, `/pipeline/${dealId}`);

    const byInvoiceNumber = await read(tenantA, `INV-${unique}-1`);
    const numberInvoiceGroup = group(byInvoiceNumber, "invoices");
    assert.equal(
      numberInvoiceGroup?.items.find((item) => item.id === invoiceContactId)?.href,
      `/invoices/${invoiceContactId}`,
    );
    assert.equal(
      numberInvoiceGroup?.items.find((item) => item.id === invoiceContactId)?.detail,
      `Invoice Customer ${unique}`,
    );

    const byInvoiceCustomer = await read(tenantA, `Invoice Customer ${unique}`);
    assert.ok(
      group(byInvoiceCustomer, "invoices")?.items.some((item) => item.id === invoiceContactId),
      "an invoice is found by its contact customer name",
    );

    const byInvoiceCompany = await read(tenantA, `Bill Co ${unique}`);
    assert.ok(
      group(byInvoiceCompany, "invoices")?.items.some((item) => item.id === invoiceCompanyId),
      "an invoice is found by its company customer name",
    );

    const byQuoteTitle = await read(tenantA, `Quote ${unique}`);
    assert.equal(
      group(byQuoteTitle, "quotes")?.items.find((item) => item.id === quoteId)?.href,
      `/quotes/${quoteId}`,
    );
    const byQuoteNumber = await read(tenantA, `Q-${unique}`);
    assert.ok(group(byQuoteNumber, "quotes")?.items.some((item) => item.id === quoteId));

    const byService = await read(tenantA, `Service ${unique}`);
    assert.equal(
      group(byService, "services")?.items.find((item) => item.id === serviceId)?.href,
      `/services?service=${serviceId}`,
    );

    assert.equal(group(byCompany, "companies")?.label, "Companies");
    assert.equal(dealGroup?.label, "Deals");
    assert.equal(numberInvoiceGroup?.label, "Invoices");
    assert.equal(group(byQuoteTitle, "quotes")?.label, "Quotes");
    assert.equal(group(byService, "services")?.label, "Services");
  });

  test("tenant scope hides other businesses and deleted or archived records", async () => {
    const hidden = await read(tenantA, `Hidden ${unique}`);
    assert.equal(hidden.total, 0);
    assert.deepEqual(hidden.groups.flatMap((entry) => entry.items), []);

    const foreign = await read(tenantA, `Other Business ${unique}`);
    assert.equal(foreign.total, 0);

    const own = await read(tenantB, `Other Business ${unique}`);
    assert.ok(own.total > 0);
    assert.equal(own.groups.flatMap((entry) => entry.items).some((item) => item.id === contactNameId), false);
  });

  test("a one-character search is not run and no matches uses the empty line", async () => {
    assert.equal(RECORD_SEARCH_MIN, 2);
    const short = await read(tenantA, "N");
    assert.equal(short.total, 0);
    assert.deepEqual(short.groups, []);
    const spacedShort = await read(tenantA, "  N  ");
    assert.equal(spacedShort.total, 0);
    assert.deepEqual(spacedShort.groups, []);

    const empty = await read(tenantA, `nothing-matches-${unique}`);
    assert.equal(empty.total, 0);
    assert.deepEqual(empty.groups, []);
    assert.equal(RECORD_SEARCH_EMPTY, "No records match that search.");
  });

  test("each group is capped while the total still reports every match", async () => {
    const bulkToken = `Bulk ${unique}`;
    for (let index = 0; index < RECORD_SEARCH_GROUP_LIMIT + 2; index += 1) {
      await insertOne("contacts", {
        tenant_id: tenantA,
        name: `${bulkToken} ${index}`,
        lifecycle: "won", won_at: "2026-12-01T00:00:00.000Z",
      });
    }
    const result = await read(tenantA, bulkToken);
    const contacts = group(result, "contacts");
    assert.equal(contacts?.items.length, RECORD_SEARCH_GROUP_LIMIT);
    assert.equal(contacts?.total, RECORD_SEARCH_GROUP_LIMIT + 2);
    assert.ok(result.total >= RECORD_SEARCH_GROUP_LIMIT + 2);
  });

  test("disabled features hide their groups and a tenant only sees its allowed records", async () => {
    const contactsOnly = [featureKey("core_crm", "contacts")];
    const result = await read(tenantA, `Company ${unique}`, contactsOnly);
    assert.equal(result.groups.some((entry) => entry.key === "companies"), true);
    assert.equal(result.groups.some((entry) => entry.key === "deals"), false);
    assert.equal(result.groups.some((entry) => entry.key === "invoices"), false);
    assert.equal(result.groups.some((entry) => entry.key === "quotes"), false);
    assert.equal(result.groups.some((entry) => entry.key === "services"), false);

    const none = await read(tenantA, `Deal ${unique}`, []);
    assert.equal(none.total, 0);
    assert.deepEqual(none.groups, []);

    const quotesOnly = [featureKey("core_crm", "quotes")];
    const quotes = await read(tenantA, `Quote ${unique}`, quotesOnly);
    assert.equal(quotes.groups.some((entry) => entry.key === "quotes"), true);
    assert.equal(quotes.groups.some((entry) => entry.key === "services"), false);
  });

  test("the overlay uses the shortcut, debounce, minimum, cap, empty line and record links", () => {
    const shellSource = readFileSync("components/client/AppShell.tsx", "utf8");
    const headerSource = readFileSync("components/shared/HeaderUtilities.tsx", "utf8");
    const overlaySource = readFileSync("components/client/GlobalSearch.tsx", "utf8");
    const actionSource = readFileSync("app/(client)/search-actions.ts", "utf8");
    const readerSource = readFileSync("lib/db/record-search.ts", "utf8");

    assert.match(shellSource, /GlobalSearchProvider/);
    assert.match(headerSource, /useGlobalSearch/);
    assert.match(headerSource, /aria-label="Search records"/);
    assert.match(headerSource, /search\.open/);
    assert.match(overlaySource, /RECORD_SEARCH_DEBOUNCE_MS/);
    assert.match(overlaySource, /RECORD_SEARCH_MIN/);
    assert.match(overlaySource, /RECORD_SEARCH_EMPTY/);
    assert.match(overlaySource, /metaKey \|\| event\.ctrlKey/);
    assert.match(overlaySource, /event\.key\.toLowerCase\(\) === "k"/);
    assert.match(overlaySource, /Dialog/);
    assert.match(overlaySource, /min-h-11/);
    assert.match(overlaySource, /rounded-control/);
    assert.doesNotMatch(overlaySource, /shadow/);
    assert.match(actionSource, /getEnabledFeatureKeys/);
    assert.match(actionSource, /session\.data\.tenant\.id/);
    assert.match(actionSource, /isClientRole/);
    assert.match(readerSource, /escapeOrValue/);
    assert.match(readerSource, /escapeLikePattern/);
    assert.match(readerSource, /RECORD_SEARCH_GROUP_LIMIT/);
    assert.match(readerSource, /\.eq\("tenant_id", tenantId\)/);
  });
}
