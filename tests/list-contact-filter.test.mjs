import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The contact filter on the Quotes and Invoices lists: one contact alone, with
 * a search, with a status, an unknown id, another business's records and the
 * CSV exports. Visits are covered by tests/visits-page.test.mjs.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP list contact filter test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const { listQuotes, listQuotesForExport } = await import("@/lib/db/quotes");
const { listCustomerInvoices, listCustomerInvoicesForExport } = await import(
  "@/lib/db/customer-invoices"
);
const { readListExport } = await import("@/lib/db/list-export");
const { readContactFilterName } = await import("@/lib/db/contact-filter");
const { filterInvoiceRows } = await import("@/lib/invoice-list");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const NOW = new Date("2026-12-20T00:00:00.000Z");
const TODAY = "2026-12-20";
const TIME_ZONE = "UTC";

let tenantA;
let tenantB;
let ana;
let ben;
let otherPerson;
let quoteAnaSent;
let quoteAnaDraft;
let quoteBenSent;
let quoteOtherSent;
let invoiceAnaSent;
let invoiceAnaPaid;
let invoiceAnaDraft;
let invoiceBenSent;
let invoiceOtherSent;

async function makeTenant(label, suffix) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `List contact filter QA ${label} ${stamp}`,
      slug: `list-contact-filter-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${suffix}`,
      timezone: "UTC",
      currency_code: "USD",
      a2p_status: "not_required",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

async function makePerson(tenantId, name, suffix) {
  const { data, error } = await service
    .from("contacts")
    .insert({
      tenant_id: tenantId,
      name,
      phone: `+1666${String(stamp).slice(-5)}${suffix}`,
      source: "manual",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

async function makeQuote(tenantId, contactId, title, status, createdAt, validUntil = null, sentAt = null) {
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
    })
    .select("id, number")
    .single();
  assert.equal(error, null, String(error));
  return data;
}

async function makeInvoice(tenantId, contactId, numberSuffix, state, totalCents, createdAt) {
  const { data, error } = await service
    .from("customer_invoices")
    .insert({
      tenant_id: tenantId,
      contact_id: contactId,
      number: `INV-LCF-${stamp}-${numberSuffix}`,
      issue_date: "2026-12-10",
      due_date: "2026-12-24",
      total_cents: totalCents,
      currency: "USD",
      state,
      sent_at: state === "draft" ? null : "2026-12-10T10:00:00.000Z",
      paid_at: state === "paid" ? "2026-12-12T10:00:00.000Z" : null,
      created_at: createdAt,
    })
    .select("id, number")
    .single();
  assert.equal(error, null, String(error));
  return data;
}

beforeAll(async () => {
  await db.unsafe(readFileSync("supabase/migrations/20261219010000_list_contact_filters.sql", "utf8"));
  await db.unsafe("notify pgrst, 'reload schema'");

  tenantA = await makeTenant("a", "1");
  tenantB = await makeTenant("b", "2");
  ana = await makePerson(tenantA, `Ana Filter ${stamp}`, "1");
  ben = await makePerson(tenantA, `Ben Filter ${stamp}`, "2");
  otherPerson = await makePerson(tenantB, `Other Filter ${stamp}`, "3");

  quoteAnaSent = await makeQuote(
    tenantA,
    ana,
    "Brake Ana sent",
    "sent",
    "2026-12-15T10:00:00.000Z",
    "2026-12-31",
    "2026-12-15T10:00:00.000Z",
  );
  quoteAnaDraft = await makeQuote(
    tenantA,
    ana,
    "Brake Ana draft",
    "draft",
    "2026-12-16T10:00:00.000Z",
  );
  quoteBenSent = await makeQuote(
    tenantA,
    ben,
    "Brake Ben sent",
    "sent",
    "2026-12-17T10:00:00.000Z",
    "2026-12-31",
    "2026-12-17T10:00:00.000Z",
  );
  quoteOtherSent = await makeQuote(
    tenantB,
    otherPerson,
    "Brake other sent",
    "sent",
    "2026-12-18T10:00:00.000Z",
    "2026-12-31",
    "2026-12-18T10:00:00.000Z",
  );

  invoiceAnaSent = await makeInvoice(tenantA, ana, "A1", "sent", 10000, "2026-12-10T10:00:00.000Z");
  invoiceAnaPaid = await makeInvoice(tenantA, ana, "A2", "paid", 5000, "2026-12-11T10:00:00.000Z");
  invoiceAnaDraft = await makeInvoice(tenantA, ana, "A3", "draft", 3000, "2026-12-12T10:00:00.000Z");
  invoiceBenSent = await makeInvoice(tenantA, ben, "B1", "sent", 7000, "2026-12-13T10:00:00.000Z");
  invoiceOtherSent = await makeInvoice(
    tenantB,
    otherPerson,
    "C1",
    "sent",
    9000,
    "2026-12-14T10:00:00.000Z",
  );
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("the contact filter alone narrows quotes to that contact only", async () => {
  const result = await listQuotes(service, tenantA, TODAY, { contactId: ana, timeZone: TIME_ZONE });
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok) return;
  assert.equal(result.total, 2);
  assert.equal(result.allTotal, 2);
  assert.deepEqual(
    result.data.map((row) => row.id),
    [quoteAnaDraft.id, quoteAnaSent.id],
    "newest first, and only Ana's quotes",
  );
  assert.equal(result.data.every((row) => row.contactId === ana), true);
  assert.equal(result.data.some((row) => row.id === quoteBenSent.id), false);
  assert.equal(result.data.some((row) => row.id === quoteOtherSent.id), false);
});

test("the quote contact filter works with search and status", async () => {
  const searched = await listQuotes(service, tenantA, TODAY, {
    contactId: ana,
    search: "Brake",
    timeZone: TIME_ZONE,
  });
  assert.equal(searched.ok, true);
  if (!searched.ok) return;
  assert.equal(searched.total, 2);
  assert.equal(searched.data.every((row) => row.contactId === ana), true);

  const noLeak = await listQuotes(service, tenantA, TODAY, {
    contactId: ana,
    search: "Ben",
    timeZone: TIME_ZONE,
  });
  assert.equal(noLeak.ok, true);
  if (!noLeak.ok) return;
  assert.equal(noLeak.data.length, 0, "searching another contact's name cannot cross the contact filter");

  const status = await listQuotes(service, tenantA, TODAY, {
    contactId: ana,
    status: "draft",
    timeZone: TIME_ZONE,
  });
  assert.equal(status.ok, true);
  if (!status.ok) return;
  assert.equal(status.total, 1);
  assert.equal(status.data[0].id, quoteAnaDraft.id);
  assert.equal(status.allTotal, 2, "the count line stays on Ana's quotes");
});

test("an unknown contact id gives no quotes and another business never shows", async () => {
  const unknownId = randomUUID();
  const unknown = await listQuotes(service, tenantA, TODAY, {
    contactId: unknownId,
    timeZone: TIME_ZONE,
  });
  assert.equal(unknown.ok, true);
  if (!unknown.ok) return;
  assert.deepEqual(unknown.data, []);
  assert.equal(unknown.total, 0);
  assert.equal(unknown.allTotal, 0);

  const crossedFromA = await listQuotes(service, tenantA, TODAY, {
    contactId: otherPerson,
    timeZone: TIME_ZONE,
  });
  assert.equal(crossedFromA.ok, true);
  if (crossedFromA.ok) assert.equal(crossedFromA.data.length, 0);

  const crossedFromB = await listQuotes(service, tenantB, TODAY, {
    contactId: ana,
    timeZone: TIME_ZONE,
  });
  assert.equal(crossedFromB.ok, true);
  if (crossedFromB.ok) assert.equal(crossedFromB.data.length, 0);

  const ownB = await listQuotes(service, tenantB, TODAY, {
    contactId: otherPerson,
    timeZone: TIME_ZONE,
  });
  assert.equal(ownB.ok, true);
  if (ownB.ok) assert.deepEqual(ownB.data.map((row) => row.id), [quoteOtherSent.id]);

  const exported = await listQuotesForExport(service, tenantA, TODAY, {
    contactId: ana,
    timeZone: TIME_ZONE,
  });
  assert.equal(exported.ok, true);
  if (exported.ok) {
    assert.equal(exported.data.length, 2);
    assert.equal(exported.data.every((row) => row.contactId === ana), true);
  }
});

test("the contact filter alone narrows invoices to that customer only", async () => {
  const result = await listCustomerInvoices(service, tenantA, TODAY, { contactId: ana });
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok) return;
  assert.equal(result.data.total, 3);
  assert.deepEqual(
    result.data.rows.map((row) => row.id),
    [invoiceAnaDraft.id, invoiceAnaPaid.id, invoiceAnaSent.id],
    "newest first, and only Ana's invoices",
  );
  assert.equal(result.data.rows.every((row) => row.customerName === `Ana Filter ${stamp}`), true);
  assert.equal(result.data.rows.some((row) => row.id === invoiceBenSent.id), false);
  assert.equal(result.data.rows.some((row) => row.id === invoiceOtherSent.id), false);
});

test("the invoice contact filter works with search, status and sent with balance", async () => {
  const all = await listCustomerInvoices(service, tenantA, TODAY, { contactId: ana });
  assert.equal(all.ok, true);
  if (!all.ok) return;
  assert.equal(filterInvoiceRows(all.data.rows, "Ana").length, 3);
  assert.deepEqual(
    filterInvoiceRows(all.data.rows, "-A2").map((row) => row.id),
    [invoiceAnaPaid.id],
  );
  assert.equal(
    filterInvoiceRows(all.data.rows, "Ben").length,
    0,
    "searching another customer's name stays inside the contact filter",
  );

  const paid = await listCustomerInvoices(service, tenantA, TODAY, {
    contactId: ana,
    state: "paid",
  });
  assert.equal(paid.ok, true);
  if (!paid.ok) return;
  assert.equal(paid.data.total, 1);
  assert.deepEqual(paid.data.rows.map((row) => row.id), [invoiceAnaPaid.id]);

  const sent = await listCustomerInvoices(service, tenantA, TODAY, {
    contactId: ana,
    state: "sent",
  });
  assert.equal(sent.ok, true);
  if (!sent.ok) return;
  assert.equal(sent.data.total, 1);
  assert.deepEqual(sent.data.rows.map((row) => row.id), [invoiceAnaSent.id]);

  const owed = await listCustomerInvoices(service, tenantA, TODAY, {
    contactId: ana,
    state: "sent",
    sentWithBalance: true,
  });
  assert.equal(owed.ok, true, JSON.stringify(owed));
  if (!owed.ok) return;
  assert.equal(owed.data.total, 1);
  assert.deepEqual(owed.data.rows.map((row) => row.id), [invoiceAnaSent.id]);

  const allOwed = await listCustomerInvoices(service, tenantA, TODAY, { sentWithBalance: true });
  assert.equal(allOwed.ok, true);
  if (allOwed.ok) assert.equal(allOwed.data.total, 2);
});

test("an unknown contact id gives no invoices and another business never shows", async () => {
  const unknownId = randomUUID();
  const unknown = await listCustomerInvoices(service, tenantA, TODAY, { contactId: unknownId });
  assert.equal(unknown.ok, true);
  if (!unknown.ok) return;
  assert.deepEqual(unknown.data.rows, []);
  assert.equal(unknown.data.total, 0);

  const unknownOwed = await listCustomerInvoices(service, tenantA, TODAY, {
    contactId: unknownId,
    sentWithBalance: true,
  });
  assert.equal(unknownOwed.ok, true);
  if (unknownOwed.ok) {
    assert.deepEqual(unknownOwed.data.rows, []);
    assert.equal(unknownOwed.data.total, 0);
  }

  const crossedFromA = await listCustomerInvoices(service, tenantA, TODAY, {
    contactId: otherPerson,
  });
  assert.equal(crossedFromA.ok, true);
  if (crossedFromA.ok) assert.equal(crossedFromA.data.rows.length, 0);

  const crossedFromB = await listCustomerInvoices(service, tenantB, TODAY, { contactId: ana });
  assert.equal(crossedFromB.ok, true);
  if (crossedFromB.ok) assert.equal(crossedFromB.data.rows.length, 0);

  const ownB = await listCustomerInvoices(service, tenantB, TODAY, { contactId: otherPerson });
  assert.equal(ownB.ok, true);
  if (ownB.ok) {
    assert.deepEqual(ownB.data.rows.map((row) => row.id), [invoiceOtherSent.id]);
  }

  const exported = await listCustomerInvoicesForExport(service, tenantA, TODAY, {
    contactId: ana,
  });
  assert.equal(exported.ok, true);
  if (exported.ok) {
    assert.equal(exported.data.length, 3);
    assert.equal(exported.data.every((row) => row.customerName === `Ana Filter ${stamp}`), true);
  }
});

test("the contact chip name is tenant scoped and unknown ids read empty", async () => {
  const own = await readContactFilterName(service, tenantA, ana);
  assert.equal(own.ok, true);
  if (own.ok) assert.equal(own.data, `Ana Filter ${stamp}`);

  const unknown = await readContactFilterName(service, tenantA, randomUUID());
  assert.equal(unknown.ok, true);
  if (unknown.ok) assert.equal(unknown.data, null);

  const crossed = await readContactFilterName(service, tenantA, otherPerson);
  assert.equal(crossed.ok, true);
  if (crossed.ok) assert.equal(crossed.data, null);

  const otherOwn = await readContactFilterName(service, tenantB, otherPerson);
  assert.equal(otherOwn.ok, true);
  if (otherOwn.ok) assert.equal(otherOwn.data, `Other Filter ${stamp}`);
});

test("the quotes and invoices CSV exports keep the contact filter", async () => {
  const tenantAO = { id: tenantA, timezone: "UTC", currency_code: "USD" };
  const quotes = await readListExport(
    service,
    tenantAO,
    { kind: "quotes", contact: ana },
    { now: NOW },
  );
  assert.equal(quotes.ok, true, JSON.stringify(quotes));
  if (!quotes.ok) return;
  assert.equal(quotes.data.rowCount, 2);
  assert.ok(quotes.data.csv.includes(quoteAnaSent.number));
  assert.ok(quotes.data.csv.includes(quoteAnaDraft.number));
  assert.equal(quotes.data.csv.includes(quoteBenSent.number), false);
  assert.equal(quotes.data.csv.includes(`Other Filter ${stamp}`), false);

  const invoices = await readListExport(
    service,
    tenantAO,
    { kind: "invoices", contact: ana },
    { now: NOW },
  );
  assert.equal(invoices.ok, true, JSON.stringify(invoices));
  if (!invoices.ok) return;
  assert.equal(invoices.data.rowCount, 3);
  assert.ok(invoices.data.csv.includes(invoiceAnaSent.number));
  assert.ok(invoices.data.csv.includes(invoiceAnaPaid.number));
  assert.equal(invoices.data.csv.includes(invoiceBenSent.number), false);
  assert.equal(invoices.data.csv.includes(invoiceOtherSent.number), false);

  const owed = await readListExport(
    service,
    tenantAO,
    { kind: "invoices", contact: ana, range: "this-month", filter: "unpaid" },
    { now: NOW },
  );
  assert.equal(owed.ok, true, JSON.stringify(owed));
  if (owed.ok) assert.equal(owed.data.csv.includes(invoiceAnaSent.number), true);
});
