import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

/**
 * The public client page reader: one token reads one contact's quotes and
 * invoices only, drafts never enter, void invoices do, and paging is a slice
 * of the same batched reads.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP client page reader test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const { CLIENT_DOCUMENTS_PAGE_SIZE, CLIENT_PAGE } = await import("@/lib/client-page");
const { getClientPageByToken } = await import("@/lib/db/client-page");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const TODAY = "2026-12-20";

const tokenA = randomBytes(24).toString("hex");
const tokenA2 = randomBytes(24).toString("hex");
const tokenEmpty = randomBytes(24).toString("hex");
const tokenB = randomBytes(24).toString("hex");
const quoteTokenA = randomBytes(24).toString("hex");
const quoteTokenOther = randomBytes(24).toString("hex");
const quoteTokenB = randomBytes(24).toString("hex");
const invoiceTokenPart = randomBytes(24).toString("hex");
const invoiceTokenVoid = randomBytes(24).toString("hex");
const invoiceTokenA2 = randomBytes(24).toString("hex");
const invoiceTokenB = randomBytes(24).toString("hex");

let tenantA;
let tenantB;
let personA;
let personA2;
let personEmpty;
let personB;
let quoteSentNumber;
let draftQuoteNumber;
let draftInvoiceNumber;
let extraInvoiceNumbers = [];

async function makeTenant(label, suffix) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Client page QA ${label} ${stamp}`,
      slug: `client-page-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1777${String(stamp).slice(-5)}${suffix}`,
      timezone: "UTC",
      currency_code: "USD",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

async function makeContact(tenantId, name, suffix, token) {
  const { data, error } = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      phone: `+1888${String(stamp).slice(-5)}${suffix}`,
      source: "manual",
      client_token: token,
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

async function makeQuote({
  tenantId,
  contactId,
  title,
  status,
  validUntil = "2026-12-31",
  sentAt = "2026-12-18T10:00:00.000Z",
  createdAt,
  token,
  cents,
}) {
  const { data, error } = await service
    .from("quotes")
    .insert({
      tenant_id: tenantId,
      contact_id: contactId,
      title,
      status,
      valid_until: validUntil,
      sent_at: sentAt,
      created_at: createdAt,
      token,
    })
    .select("id, number")
    .single();
  assert.equal(error, null, String(error));
  const line = await service.from("quote_lines").insert({
    quote_id: data.id,
    description: `${title} line`,
    quantity: 1,
    unit_price_cents: cents,
    position: 0,
  });
  assert.equal(line.error, null, String(line.error));
  return data;
}

async function makeInvoice({
  tenantId,
  contactId,
  number,
  issueDate,
  state,
  totalCents,
  token,
  sentAt = "2026-12-16T10:00:00.000Z",
}) {
  const { data, error } = await service
    .from("customer_invoices")
    .insert({
      tenant_id: tenantId,
      contact_id: contactId,
      number: `${number}-${stamp}`,
      issue_date: issueDate,
      due_date: "2026-12-31",
      total_cents: totalCents,
      currency: "USD",
      state,
      token,
      sent_at: state === "draft" ? null : sentAt,
      voided_at: state === "void" ? "2026-12-17T10:00:00.000Z" : null,
      created_at: `${issueDate}T10:00:00.000Z`,
    })
    .select("id, number")
    .single();
  assert.equal(error, null, String(error));
  return data;
}

beforeAll(async () => {
  tenantA = await makeTenant("a", "1");
  tenantB = await makeTenant("b", "2");
  personA = await makeContact(tenantA, "Client Page A", "1", tokenA);
  personA2 = await makeContact(tenantA, "Client Page A2", "2", tokenA2);
  personEmpty = await makeContact(tenantA, "Client Page Empty", "3", tokenEmpty);
  personB = await makeContact(tenantB, "Client Page B", "4", tokenB);

  const sentQuote = await makeQuote({
    tenantId: tenantA,
    contactId: personA,
    title: "Sent quote",
    status: "sent",
    createdAt: "2026-12-18T10:00:00.000Z",
    token: quoteTokenA,
    cents: 10000,
  });
  quoteSentNumber = sentQuote.number;
  const draftQuote = await makeQuote({
    tenantId: tenantA,
    contactId: personA,
    title: "Draft quote",
    status: "draft",
    createdAt: "2026-12-19T10:00:00.000Z",
    token: null,
    cents: 70000,
  });
  draftQuoteNumber = draftQuote.number;
  await makeQuote({
    tenantId: tenantA,
    contactId: personA2,
    title: "Other contact quote",
    status: "sent",
    createdAt: "2026-12-18T10:00:00.000Z",
    token: quoteTokenOther,
    cents: 5000,
  });
  await makeQuote({
    tenantId: tenantB,
    contactId: personB,
    title: "Other business quote",
    status: "sent",
    createdAt: "2026-12-18T10:00:00.000Z",
    token: quoteTokenB,
    cents: 5000,
  });

  const partInvoice = await makeInvoice({
    tenantId: tenantA,
    contactId: personA,
    number: "INV-CP-PART",
    issueDate: "2026-12-16",
    state: "sent",
    totalCents: 20000,
    token: invoiceTokenPart,
  });
  const payment = await service.from("customer_invoice_payments").insert({
    tenant_id: tenantA,
    invoice_id: partInvoice.id,
    amount_cents: 5000,
    paid_on: "2026-12-17",
    method: "cash",
  });
  assert.equal(payment.error, null, String(payment.error));

  await makeInvoice({
    tenantId: tenantA,
    contactId: personA,
    number: "INV-CP-VOID",
    issueDate: "2026-12-17",
    state: "void",
    totalCents: 40000,
    token: invoiceTokenVoid,
  });

  const draftInvoice = await makeInvoice({
    tenantId: tenantA,
    contactId: personA,
    number: "INV-CP-DRAFT",
    issueDate: "2026-12-20",
    state: "draft",
    totalCents: 80000,
    token: null,
  });
  draftInvoiceNumber = draftInvoice.number;

  await makeInvoice({
    tenantId: tenantA,
    contactId: personA2,
    number: "INV-CP-A2",
    issueDate: "2026-12-18",
    state: "sent",
    totalCents: 3000,
    token: invoiceTokenA2,
  });
  await makeInvoice({
    tenantId: tenantB,
    contactId: personB,
    number: "INV-CP-B",
    issueDate: "2026-12-18",
    state: "sent",
    totalCents: 3000,
    token: invoiceTokenB,
  });

  for (const [index, issueDate] of [
    [1, "2026-12-14"],
    [2, "2026-12-13"],
    [3, "2026-12-12"],
    [4, "2026-12-11"],
  ]) {
    const extra = await makeInvoice({
      tenantId: tenantA,
      contactId: personA,
      number: `INV-CP-EXTRA-${index}`,
      issueDate,
      state: "sent",
      totalCents: 1000 * index,
      token: null,
    });
    extraInvoiceNumbers.push(extra.number);
  }
});

afterAll(async () => {
  const ids = [tenantA, tenantB].filter(Boolean);
  if (ids.length > 0) {
    await service.from("tenants").delete().in("id", ids);
  }
});

test("one token reads only that contact's sent quotes and visible invoices, including void, never drafts", async () => {
  const result = await getClientPageByToken(service, tokenA, { today: TODAY, page: "1" });
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok || !result.data) return;
  const page = result.data;

  assert.equal(page.businessName, `Client page QA a ${stamp}`);
  assert.equal(page.personName, "Client Page A");
  assert.equal(page.documents.total, 7);
  assert.equal(page.documents.rows.length, CLIENT_DOCUMENTS_PAGE_SIZE);
  assert.equal(page.documents.hasMore, true);
  assert.equal(page.documents.nextHref, `/c/${tokenA}?page=2#quotes-and-invoices`);

  assert.deepEqual(
    page.documents.rows.map((row) => row.number),
    [
      quoteSentNumber,
      `INV-CP-VOID-${stamp}`,
      `INV-CP-PART-${stamp}`,
      `INV-CP-EXTRA-1-${stamp}`,
      `INV-CP-EXTRA-2-${stamp}`,
    ],
  );
  assert.equal(page.documents.rows[0].kind, "quote");
  assert.equal(page.documents.rows[0].stateWords, "Sent");
  assert.equal(page.documents.rows[0].amountCents, 10000);
  assert.equal(page.documents.rows[0].href, `/q/${quoteTokenA}`);

  const voided = page.documents.rows.find((row) => row.number === `INV-CP-VOID-${stamp}`);
  assert.ok(voided, "a void invoice appears on the client page");
  assert.equal(voided.stateWords, "Void");
  assert.equal(voided.amountCents, 40000);
  assert.equal(voided.href, `/i/${invoiceTokenVoid}`);

  const part = page.documents.rows.find((row) => row.number === `INV-CP-PART-${stamp}`);
  assert.ok(part);
  assert.equal(part.stateWords, "Part paid");
  assert.equal(part.href, `/i/${invoiceTokenPart}`);

  assert.equal(
    page.documents.rows.some((row) => row.number === draftQuoteNumber),
    false,
    "the draft quote never appears",
  );
  assert.equal(
    page.documents.rows.some((row) => row.number === draftInvoiceNumber),
    false,
    "the unsent invoice never appears",
  );
  assert.equal(page.quotes.some((row) => row.number === draftQuoteNumber), false);
  assert.equal(page.invoices.some((row) => row.number === draftInvoiceNumber), false);
  assert.equal(page.quotes.length, 1);
  assert.equal(page.quotes[0].href, `/q/${quoteTokenA}`);
  assert.equal(page.invoices.length, 6);
  assert.equal(page.stillToPayCents, 15000 + 1000 + 2000 + 3000 + 4000);
});

test("paging reads the next page from the same rows, with no more after the last page", async () => {
  const second = await getClientPageByToken(service, tokenA, { today: TODAY, page: "2" });
  assert.equal(second.ok, true);
  if (!second.ok || !second.data) return;
  assert.equal(second.data.documents.page, 2);
  assert.equal(second.data.documents.rows.length, 7);
  assert.equal(second.data.documents.total, 7);
  assert.equal(second.data.documents.hasMore, false);
  assert.equal(second.data.documents.nextHref, null);
  assert.equal(
    second.data.documents.rows.some((row) => row.number === draftQuoteNumber),
    false,
  );
  assert.equal(
    second.data.documents.rows.some((row) => row.number === draftInvoiceNumber),
    false,
  );
  assert.ok(second.data.documents.rows.some((row) => row.number === `INV-CP-EXTRA-4-${stamp}`));
});

test("another customer or another business never enters this token's list, and an empty contact shows nothing yet", async () => {
  const resultA2 = await getClientPageByToken(service, tokenA2, { today: TODAY });
  assert.equal(resultA2.ok, true);
  assert.ok(resultA2.ok && resultA2.data);
  if (resultA2.ok && resultA2.data) {
    assert.deepEqual(
      resultA2.data.documents.rows.map((row) => row.kind),
      ["quote", "invoice"],
    );
    assert.equal(resultA2.data.documents.total, 2);
    assert.equal(resultA2.data.documents.rows[0].href, `/q/${quoteTokenOther}`);
    assert.equal(resultA2.data.documents.rows[1].href, `/i/${invoiceTokenA2}`);
  }

  const resultB = await getClientPageByToken(service, tokenB, { today: TODAY });
  assert.equal(resultB.ok, true);
  if (resultB.ok && resultB.data) {
    assert.equal(resultB.data.documents.total, 2);
    assert.equal(resultB.data.documents.rows[0].href, `/q/${quoteTokenB}`);
    assert.equal(resultB.data.documents.rows[1].href, `/i/${invoiceTokenB}`);
    assert.equal(
      resultB.data.documents.rows.some((row) => row.number.includes("INV-CP-PART")),
      false,
    );
  }

  const empty = await getClientPageByToken(service, tokenEmpty, { today: TODAY });
  assert.equal(empty.ok, true);
  if (empty.ok && empty.data) {
    assert.deepEqual(empty.data.documents, {
      rows: [],
      page: 1,
      total: 0,
      hasMore: false,
      nextHref: null,
    });
    assert.equal(CLIENT_PAGE.documentsEmpty, "Nothing here yet.");
  }

  const bad = await getClientPageByToken(service, "not-a-token", { today: TODAY });
  assert.deepEqual(bad, { ok: true, data: null });

  const unknown = await getClientPageByToken(service, randomBytes(24).toString("hex"), {
    today: TODAY,
  });
  assert.deepEqual(unknown, { ok: true, data: null });
});
