import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

/**
 * The global record search reads only the signed-in business's records, groups
 * them as Contacts, Leads, Invoices, Quotes, Payments, Refunds and Projects,
 * finds an invoice by its number, a payment or refund by client, method, invoice
 * number or near amount, shows each group's full filtered list, shows an amount
 * only in the business currency and only to a caller who may see money, and
 * uses the plain empty line.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP record search test: Supabase environment is not set.");
} else {
  mock.module("server-only", () => ({}));

  const { searchBusinessRecords } = await import("@/lib/db/record-search");
  const {
    RECORD_SEARCH_GROUP_LIMIT,
    RECORD_SEARCH_MIN,
    RECORD_SEARCH_PLACEHOLDER,
    recordSearchEmpty,
    recordSeeAllHref,
    sortRecordItems,
  } = await import("@/lib/record-search");
  const { featureKey } = await import("@/lib/modules");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const unique = randomUUID().replace(/-/g, "").slice(0, 12);
  const invoiceDigits = String(100000 + Math.floor(Math.random() * 899999));
  const fullFeatures = [
    featureKey("core_crm", "contacts"),
    featureKey("core_crm", "leads"),
    featureKey("core_crm", "quotes"),
    featureKey("core_crm", "projects"),
  ];
  const money = { businessCurrency: "USD", canSeeMoney: true, timeZone: "UTC" };
  const noMoney = { businessCurrency: "USD", canSeeMoney: false, timeZone: "UTC" };

  let tenantA;
  let tenantB;
  let contactId;
  let leadId;
  let companyId;
  let invoiceId;
  let foreignCurrencyInvoiceId;
  let quoteId;
  let projectId;
  let paidInvoiceId;
  let paymentId;
  let refundedPaymentId;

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

  async function read(tenantId, text, features = fullFeatures, options = money) {
    const result = await searchBusinessRecords(service, tenantId, text, features, options);
    assert.equal(result.ok, true, JSON.stringify(result));
    return result.data;
  }

  function group(data, key) {
    return data.groups.find((entry) => entry.key === key);
  }

  function item(data, key, id) {
    return group(data, key)?.items.find((entry) => entry.id === id);
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");

    companyId = await insertOne("companies", { tenant_id: tenantA, name: `Client Co ${unique}` });
    await insertOne("companies", { tenant_id: tenantB, name: `Other Business Co ${unique}` });

    contactId = await insertOne("contacts", {
      tenant_id: tenantA,
      name: `Won Person ${unique}`,
      email: `won.${unique}@example.com`,
      phone: "+15550000001",
      lifecycle: "won",
      won_at: "2026-12-01T00:00:00.000Z",
    });
    leadId = await insertOne("contacts", {
      tenant_id: tenantA,
      name: `Lead Person ${unique}`,
      email: `lead.${unique}@example.com`,
      phone: "+15550000002",
      lifecycle: "lead",
    });
    await insertOne("contacts", {
      tenant_id: tenantB,
      name: `Other Business Person ${unique}`,
      lifecycle: "won",
      won_at: "2026-12-01T00:00:00.000Z",
    });

    invoiceId = await insertOne("customer_invoices", {
      tenant_id: tenantA,
      company_id: companyId,
      contact_id: null,
      quote_id: null,
      number: `INV-${invoiceDigits}`,
      issue_date: "2026-12-12",
      due_date: "2026-12-20",
      state: "draft",
      total_cents: 120000,
      currency: "USD",
      token: token(),
    });
    foreignCurrencyInvoiceId = await insertOne("customer_invoices", {
      tenant_id: tenantA,
      company_id: companyId,
      contact_id: null,
      quote_id: null,
      number: `INV-${invoiceDigits}-EUR`,
      issue_date: "2026-12-13",
      due_date: "2026-12-20",
      state: "draft",
      total_cents: 90000,
      currency: "EUR",
      token: token(),
    });

    quoteId = await insertOne("quotes", {
      tenant_id: tenantA,
      contact_id: contactId,
      number: `Q-${unique.slice(0, 6)}`,
      title: `Logo design ${unique}`,
      status: "draft",
    });
    const line = await service
      .from("quote_lines")
      .insert({
        quote_id: quoteId,
        description: "Logo design",
        quantity: 2,
        unit_price_cents: 45000,
        position: 0,
      });
    assert.equal(line.error, null, String(line.error));

    projectId = await insertOne("projects", {
      tenant_id: tenantA,
      name: `Website rebuild ${unique}`,
      stage: "plan",
      company_id: companyId,
      value_cents: 500000,
    });

    paidInvoiceId = await insertOne("customer_invoices", {
      tenant_id: tenantA,
      company_id: null,
      contact_id: contactId,
      quote_id: null,
      number: `INV-P-${unique}`,
      issue_date: "2026-12-14",
      due_date: "2026-12-21",
      state: "sent",
      total_cents: 1600000,
      currency: "USD",
      token: token(),
    });
    paymentId = await insertOne("customer_invoice_payments", {
      tenant_id: tenantA,
      invoice_id: paidInvoiceId,
      amount_cents: 800000,
      paid_on: "2026-12-15",
      method: "bank_transfer",
      note: `deposit ${unique}`,
    });
    refundedPaymentId = await insertOne("customer_invoice_payments", {
      tenant_id: tenantA,
      invoice_id: paidInvoiceId,
      amount_cents: 800000,
      paid_on: "2026-12-16",
      method: "cash",
      note: `refunded ${unique}`,
      refunded_at: "2026-12-17T12:00:00.000Z",
      refund_reason: "wrong amount",
    });
  });

  afterAll(async () => {
    for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
      await service.from("audit_log").delete().eq("tenant_id", tenantId);
      await service.from("tenants").delete().eq("id", tenantId);
    }
  });

  test("the five groups carry a title, a telling line, money and a record link", async () => {
    const byName = await read(tenantA, `Person ${unique}`);
    assert.equal(group(byName, "contacts")?.label, "Contacts");
    assert.equal(item(byName, "contacts", contactId)?.href, `/contacts/${contactId}`);
    assert.equal(group(byName, "leads")?.label, "Leads");
    assert.equal(item(byName, "leads", leadId)?.href, `/leads/${leadId}`);
    assert.equal(
      group(byName, "contacts")?.items.some((entry) => entry.id === leadId),
      false,
      "a lead is not in the Contacts group",
    );
    assert.equal(
      group(byName, "leads")?.items.some((entry) => entry.id === contactId),
      false,
      "a client is not in the Leads group",
    );

    const byInvoice = await read(tenantA, `INV-${invoiceDigits}`);
    const invoice = item(byInvoice, "invoices", invoiceId);
    assert.equal(invoice?.href, `/invoices/${invoiceId}`);
    assert.equal(invoice?.detail, `Client Co ${unique} · Dec 12, 2026`);
    assert.equal(invoice?.money, "$1,200.00");

    const byQuote = await read(tenantA, `Logo design ${unique}`);
    const quote = item(byQuote, "quotes", quoteId);
    assert.equal(quote?.href, `/quotes/${quoteId}`);
    assert.ok(quote?.detail?.startsWith(`Won Person ${unique} · `), String(quote?.detail));
    assert.equal(quote?.money, "$900.00", "the quote total is the sum of its lines");

    const byProject = await read(tenantA, `Website rebuild ${unique}`);
    const project = item(byProject, "projects", projectId);
    assert.equal(project?.href, `/projects/${projectId}`);
    assert.equal(project?.detail, `Client Co ${unique} · Plan`);
    assert.equal(project?.money, "$5,000.00");
  });

  test("payments and refunds match by client, invoice number, method and near amount", async () => {
    const byClient = await read(tenantA, `Won Person ${unique}`);
    const order = byClient.groups.map((entry) => entry.key);
    assert.ok(order.indexOf("contacts") >= 0);
    assert.ok(order.indexOf("invoices") > order.indexOf("contacts"));
    assert.ok(order.indexOf("payments") > order.indexOf("invoices"));
    assert.ok(order.indexOf("refunds") > order.indexOf("payments"));

    const payment = item(byClient, "payments", paymentId);
    assert.equal(payment?.kind, "Payment");
    assert.equal(payment?.status, null);
    assert.equal(payment?.href, `/payments/${paymentId}`);
    assert.equal(payment?.money, "$8,000.00");
    assert.equal(payment?.detail, `Won Person ${unique} · Dec 15, 2026 · Bank transfer`);

    const refundedPayment = item(byClient, "payments", refundedPaymentId);
    assert.equal(refundedPayment?.kind, "Payment");
    assert.equal(refundedPayment?.status, "Refunded");
    assert.equal(refundedPayment?.href, `/payments/${refundedPaymentId}`);

    const refund = item(byClient, "refunds", refundedPaymentId);
    assert.equal(refund?.kind, "Refund");
    assert.equal(refund?.status, "Refunded");
    assert.equal(refund?.href, `/payments/${refundedPaymentId}`);
    assert.equal(refund?.money, "$8,000.00");
    assert.equal(refund?.detail, `Won Person ${unique} · Dec 17, 2026`);

    const byAmount = await read(tenantA, "8000");
    assert.ok(item(byAmount, "payments", paymentId));
    assert.ok(item(byAmount, "payments", refundedPaymentId));
    assert.ok(item(byAmount, "refunds", refundedPaymentId));
    assert.equal(group(byAmount, "payments")?.notice, null);
    const byGroupedAmount = await read(tenantA, "8,000");
    assert.ok(item(byGroupedAmount, "payments", paymentId));
    assert.ok(item(byGroupedAmount, "refunds", refundedPaymentId));

    const byMethod = await read(tenantA, "bank transfer");
    assert.ok(item(byMethod, "payments", paymentId));
    assert.equal(item(byMethod, "payments", refundedPaymentId), undefined);

    const byNumber = await read(tenantA, `INV-P-${unique}`);
    assert.ok(item(byNumber, "payments", paymentId));
    assert.ok(item(byNumber, "refunds", refundedPaymentId));

    const hidden = await read(tenantA, "8000", fullFeatures, noMoney);
    assert.equal(group(hidden, "payments"), undefined);
    assert.equal(group(hidden, "refunds"), undefined);
  });

  test("an invoice number matches with or without its prefix, in any case", async () => {
    const withPrefix = await read(tenantA, `INV-${invoiceDigits}`);
    assert.ok(item(withPrefix, "invoices", invoiceId));
    const digitsOnly = await read(tenantA, invoiceDigits);
    assert.ok(item(digitsOnly, "invoices", invoiceId));
    const lower = await read(tenantA, `inv-${invoiceDigits}`.toLowerCase());
    assert.ok(item(lower, "invoices", invoiceId));
    const quoteNumber = await read(tenantA, `q-${unique.slice(0, 6)}`);
    assert.ok(item(quoteNumber, "quotes", quoteId));
  });

  test("money shows only in the business currency and only to a caller who may see it", async () => {
    const withMoney = await read(tenantA, `INV-${invoiceDigits}`);
    assert.equal(item(withMoney, "invoices", foreignCurrencyInvoiceId)?.money, null);

    const hidden = await read(tenantA, `INV-${invoiceDigits}`, fullFeatures, noMoney);
    assert.equal(item(hidden, "invoices", invoiceId)?.money, null);
    assert.equal(item(hidden, "quotes", quoteId), undefined, "the quote does not match this word");
    const hiddenQuote = await read(tenantA, `Logo design ${unique}`, fullFeatures, noMoney);
    assert.equal(item(hiddenQuote, "quotes", quoteId)?.money, null);
    const hiddenProject = await read(tenantA, `Website rebuild ${unique}`, fullFeatures, noMoney);
    assert.equal(item(hiddenProject, "projects", projectId)?.money, null);

    // A contact and a lead never carry an amount, whoever asks.
    const people = await read(tenantA, `Person ${unique}`);
    assert.equal(item(people, "contacts", contactId)?.money, null);
    assert.equal(item(people, "leads", leadId)?.money, null);
  });

  test("each group links to its own full filtered list", async () => {
    const result = await read(tenantA, `Person ${unique}`);
    for (const entry of result.groups) {
      assert.equal(
        entry.seeAllHref,
        recordSeeAllHref(entry.key, `Person ${unique}`),
        `${entry.key} has a See all link`,
      );
    }
    assert.equal(recordSeeAllHref("contacts", "log"), "/contacts?q=log");
    assert.equal(recordSeeAllHref("leads", "log"), "/leads?tab=all&q=log");
    assert.equal(recordSeeAllHref("invoices", "INV-1"), "/invoices?q=INV-1");
    assert.equal(recordSeeAllHref("quotes", "logo"), "/quotes?q=logo");
    assert.equal(recordSeeAllHref("projects", "site"), "/projects?q=site");
    assert.equal(recordSeeAllHref("companies", "acme"), "/companies?q=acme");
    assert.equal(recordSeeAllHref("expenses", "hosting"), "/expenses?q=hosting");
    assert.equal(recordSeeAllHref("payments", "acme"), "/payments?q=acme");
    assert.equal(RECORD_SEARCH_GROUP_LIMIT, 3, "three newest rows per group");
  });

  test("closest matches come first, then the database newest-first order", () => {
    const items = [{ title: "Website rebuild" }, { title: "Big logo" }, { title: "logo pack" }];
    assert.deepEqual(
      sortRecordItems(items, "logo").map((entry) => entry.title),
      ["logo pack", "Big logo", "Website rebuild"],
    );
    assert.deepEqual(
      sortRecordItems(items, "").map((entry) => entry.title),
      ["Website rebuild", "Big logo", "logo pack"],
    );
  });

  test("tenant scope hides another business and deleted or archived rows", async () => {
    const foreign = await read(tenantA, `Other Business Person ${unique}`);
    assert.equal(foreign.total, 0);
    assert.deepEqual(foreign.groups, []);

    const own = await read(tenantB, `Other Business Person ${unique}`);
    assert.ok(own.total > 0);
    assert.equal(
      own.groups.flatMap((entry) => entry.items).some((entry) => entry.id === contactId),
      false,
    );

    const archived = await insertOne("contacts", {
      tenant_id: tenantA,
      name: `Hidden Archived ${unique}`,
      lifecycle: "won",
      won_at: "2026-12-01T00:00:00.000Z",
    });
    await service.from("contacts").update({ archived_at: new Date().toISOString() }).eq("id", archived);
    const deleted = await insertOne("contacts", {
      tenant_id: tenantA,
      name: `Hidden Deleted ${unique}`,
      lifecycle: "lead",
    });
    await service.from("contacts").update({ deleted_at: new Date().toISOString() }).eq("id", deleted);
    const hidden = await read(tenantA, `Hidden ${unique}`);
    assert.equal(hidden.total, 0);
  });

  test("a one-character search is not run and no match uses the plain empty line", async () => {
    assert.equal(RECORD_SEARCH_MIN, 2);
    const short = await read(tenantA, "W");
    assert.equal(short.total, 0);
    assert.deepEqual(short.groups, []);

    const empty = await read(tenantA, `nothing-matches-${unique}`);
    assert.equal(empty.total, 0);
    assert.deepEqual(empty.groups, []);
    assert.equal(
      recordSearchEmpty("log"),
      'Nothing matched "log". Try a company, a person, an invoice or quote number, an expense or a payment.',
    );
    assert.equal(recordSearchEmpty(`nothing-matches-${unique}`), `Nothing matched "nothing-matches-${unique}". Try a company, a person, an invoice or quote number, an expense or a payment.`);
  });

  test("each group is capped while the total still counts every match", async () => {
    const bulk = `Bulk ${unique}`;
    for (let index = 0; index < RECORD_SEARCH_GROUP_LIMIT + 2; index += 1) {
      await insertOne("contacts", {
        tenant_id: tenantA,
        name: `${bulk} lead ${index}`,
        lifecycle: "lead",
      });
    }
    const result = await read(tenantA, bulk);
    const leads = group(result, "leads");
    assert.equal(leads?.items.length, RECORD_SEARCH_GROUP_LIMIT);
    assert.equal(leads?.total, RECORD_SEARCH_GROUP_LIMIT + 2);
    assert.ok(result.total >= RECORD_SEARCH_GROUP_LIMIT + 2);
  });

  test("a feature that is off hides its group", async () => {
    const contactsOnly = [featureKey("core_crm", "contacts")];
    const result = await read(tenantA, `Person ${unique}`, contactsOnly);
    assert.deepEqual(
      result.groups.map((entry) => entry.key),
      ["contacts"],
    );

    const none = await read(tenantA, `Person ${unique}`, []);
    assert.equal(none.total, 0);
    assert.deepEqual(none.groups, []);

    const quotesOnly = [featureKey("core_crm", "quotes")];
    const quotes = await read(tenantA, `Logo design ${unique}`, quotesOnly);
    assert.deepEqual(quotes.groups.map((entry) => entry.key), ["quotes"]);
  });

  test("the overlay keeps the shortcut, the delay, the money line, See all and the empty line", () => {
    const shellSource = readFileSync("components/client/AppShell.tsx", "utf8");
    const headerSource = readFileSync("components/shared/HeaderUtilities.tsx", "utf8");
    const overlaySource = readFileSync("components/client/GlobalSearch.tsx", "utf8");
    const actionSource = readFileSync("app/(client)/search-actions.ts", "utf8");
    const readerSource = readFileSync("lib/db/record-search.ts", "utf8");
    const rolesSource = readFileSync("lib/auth/roles.ts", "utf8");

    assert.match(shellSource, /GlobalSearchProvider/);
    assert.match(headerSource, /useGlobalSearch/);
    assert.match(headerSource, /aria-label="Search this business"/);
    assert.match(headerSource, /aria-keyshortcuts="Control\+K Meta\+K"/);
    assert.match(headerSource, /size-7 touch-target/);
    assert.match(overlaySource, /RECORD_SEARCH_DEBOUNCE_MS/);
    assert.match(overlaySource, /RECORD_SEARCH_MIN/);
    assert.match(overlaySource, /recordSearchEmpty/);
    assert.match(overlaySource, /recordSeeAllLabel/);
    assert.match(overlaySource, /item\.money/);
    assert.match(overlaySource, /metaKey \|\| event\.ctrlKey/);
    assert.match(overlaySource, /event\.key\.toLowerCase\(\) === "k"/);
    assert.match(overlaySource, /Dialog/);
    assert.match(overlaySource, /min-h-11/);
    assert.match(overlaySource, /rounded-control/);
    assert.doesNotMatch(overlaySource, /shadow/);
    assert.match(actionSource, /getEnabledFeatureKeys/);
    assert.match(actionSource, /const \{ tenant, role \} = session\.data/);
    assert.match(actionSource, /const tenantId = tenant\.id/);
    assert.match(actionSource, /isClientRole/);
    assert.match(actionSource, /canSeeMoney\(role\)/);
    assert.match(actionSource, /tenant\.currency_code/);
    assert.match(rolesSource, /export function canSeeMoney/);
    assert.match(readerSource, /orIlikePattern/);
    assert.match(readerSource, /escapeLikePattern/);
    assert.match(readerSource, /RECORD_SEARCH_GROUP_LIMIT/);
    assert.match(readerSource, /\.eq\("tenant_id", tenantId\)/);
    assert.match(readerSource, /recordSeeAllHref/);
    assert.match(readerSource, /sortRecordItems/);

    // The field is a combobox that never traps the rest of the app.
    assert.match(overlaySource, /role="combobox"/);
    assert.match(overlaySource, /aria-activedescendant/);
    assert.match(overlaySource, /aria-autocomplete="list"/);
    assert.match(overlaySource, /searchPaletteKey\(event\.key, activeIndex, ordered\.length\)/);
    assert.equal(overlaySource.includes("inert"), false, "nothing inerts the rest of the app");
    assert.equal(overlaySource.includes("focusin"), false, "no focus trap is installed");
    assert.equal(headerSource.includes("<input"), false, "the narrow header keeps a button");
    assert.equal(
      RECORD_SEARCH_PLACEHOLDER,
      "Search companies, people, invoices, quotes, expenses and payments",
    );
    assert.equal(actionSource.includes("tenantId: input"), false, "a caller cannot pass a business");

    // The projects list takes the same word, so See all projects is filtered.
    assert.match(readFileSync("app/(client)/projects/page.tsx", "utf8"), /params\.q/);
    assert.match(readFileSync("lib/db/projects.ts", "utf8"), /options\.search/);
    assert.match(readFileSync("lib/project-list.ts", "utf8"), /params\.set\("q", search\)/);
  });
}

test("the search covers companies, expenses and payments in one order", () => {
  const reader = readFileSync("lib/db/record-search.ts", "utf8");
  const order = ["companies", "contacts", "invoices", "quotes", "expenses", "payments"];
  let cursor = -1;
  for (const key of order) {
    const at = reader.indexOf(`key: "${key}"`);
    assert.ok(at > cursor, `${key} comes after the kind before it`);
    cursor = at;
  }
  assert.match(reader, /from\("companies"\)/);
  assert.match(reader, /from\("expenses"\)/);
  assert.match(reader, /from\("customer_invoice_payments"\)/);
  assert.match(reader, /\.eq\("tenant_id", tenantId\)/);
  assert.match(reader, /\.limit\(limit\)/);
  const words = readFileSync("lib/record-search.ts", "utf8");
  assert.match(words, /Search companies, people, invoices, quotes, expenses and payments/);
});
