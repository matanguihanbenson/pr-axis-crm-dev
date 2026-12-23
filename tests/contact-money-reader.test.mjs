import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The contact Money reader: one tenant-filtered read for one person's
 * invoices and payments, with Dashboard money rules, newest-first rows,
 * server pages and no records from another business.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP contact money reader test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const { getContactMoney } = await import("@/lib/db/contact-money");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const TODAY = "2026-12-20";

let tenantA;
let tenantB;
let personA;
let emptyPersonA;
let personB;
let handPersonA;

async function makeTenant(label, suffix) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Contact money QA ${label} ${stamp}`,
      slug: `contact-money-qa-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      phone_number: `+1555${String(stamp).slice(-5)}${suffix}`,
      timezone: "Asia/Manila",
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

beforeAll(async () => {
  tenantA = await makeTenant("a", "1");
  tenantB = await makeTenant("b", "2");
  personA = await makePerson(tenantA, "Money Person", "1");
  emptyPersonA = await makePerson(tenantA, "Empty Money Person", "2");
  personB = await makePerson(tenantB, "Other Money Person", "3");
  handPersonA = await makePerson(tenantA, "Hand Paid Person", "4");

  const invoices = await service
    .from("customer_invoices")
    .insert([
      {
        tenant_id: tenantA,
        contact_id: personA,
        number: `INV-CM-${stamp}-1`,
        issue_date: "2026-12-10",
        due_date: "2026-12-17",
        total_cents: 10000,
        currency: "USD",
        state: "sent",
        sent_at: "2026-12-10T10:00:00.000Z",
        created_at: "2026-12-15T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        contact_id: personA,
        number: `INV-CM-${stamp}-2`,
        issue_date: "2026-12-11",
        due_date: "2026-12-21",
        total_cents: 5000,
        currency: "USD",
        state: "paid",
        sent_at: "2026-12-11T10:00:00.000Z",
        paid_at: "2026-12-13T10:00:00.000Z",
        created_at: "2026-12-14T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        contact_id: personA,
        number: `INV-CM-${stamp}-3`,
        issue_date: "2026-12-12",
        due_date: "2026-12-26",
        total_cents: 7000,
        currency: "USD",
        state: "draft",
        created_at: "2026-12-13T10:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        contact_id: personA,
        number: `INV-CM-${stamp}-4`,
        issue_date: "2026-12-13",
        due_date: "2026-12-23",
        total_cents: 8000,
        currency: "USD",
        state: "void",
        voided_at: "2026-12-14T10:00:00.000Z",
        created_at: "2026-12-12T10:00:00.000Z",
      },
      {
        // Marked paid by hand, with a real timestamp: 02:00 on 20 Dec in Manila,
        // which is still 19 Dec in UTC. The Money block must read the Manila day.
        tenant_id: tenantA,
        contact_id: handPersonA,
        number: `INV-CM-${stamp}-5`,
        issue_date: "2026-12-18",
        due_date: "2026-12-19",
        total_cents: 3000,
        currency: "USD",
        state: "paid",
        sent_at: "2026-12-18T02:00:00.000Z",
        paid_at: "2026-12-19T18:00:00.000Z",
        created_at: "2026-12-19T18:00:00.000Z",
      },
      {
        tenant_id: tenantB,
        contact_id: personB,
        number: `INV-CM-B-${stamp}`,
        issue_date: "2026-12-09",
        due_date: "2026-12-20",
        total_cents: 3000,
        currency: "USD",
        state: "sent",
        sent_at: "2026-12-09T10:00:00.000Z",
        created_at: "2026-12-16T10:00:00.000Z",
      },
    ])
    .select("id, number, tenant_id, contact_id, state, created_at");
  assert.equal(invoices.error, null, String(invoices.error));
  const aRows = invoices.data
    .filter((row) => row.tenant_id === tenantA)
    .sort((left, right) => left.number.localeCompare(right.number));
  const [sent, paid] = aRows;
  const payments = await service.from("customer_invoice_payments").insert([
    {
      tenant_id: tenantA,
      invoice_id: sent.id,
      amount_cents: 4000,
      paid_on: "2026-12-12",
      method: "cash",
    },
    {
      tenant_id: tenantA,
      invoice_id: paid.id,
      amount_cents: 5000,
      paid_on: "2026-12-13",
      method: "cash",
    },
  ]);
  assert.equal(payments.error, null, String(payments.error));
});

afterAll(async () => {
  for (const tenantId of [tenantA, tenantB].filter(Boolean)) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await service.from("tenants").delete().eq("id", tenantId);
  }
  await db.close();
});

test("the contact money reader returns one person's Dashboard totals, rows and dates", async () => {
  const result = await getContactMoney(service, tenantA, personA, {
    today: TODAY,
    currency: "USD",
    page: 1,
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok) return;
  const data = result.data;

  assert.equal(data.hasInvoices, true);
  assert.equal(data.invoicedCents, 15000);
  assert.equal(data.paidCents, 9000);
  assert.equal(data.owedCents, 6000);
  assert.equal(data.firstInvoicedOn, "2026-12-10");
  assert.equal(data.lastPaymentOn, "2026-12-13");
  assert.equal(data.currency, "USD");
  assert.equal(data.totalInvoices, 4);
  assert.equal(data.rows.length, 3);
  assert.equal(data.hasMore, true);
  assert.deepEqual(
    data.rows.map((row) => row.stateWords),
    ["Part paid", "Paid", "Draft"],
  );
  assert.equal(data.rows[0].dueWords, "3 days late");
  assert.equal(data.rows[1].dueWords, "due 21 Dec");
  assert.equal(data.rows[2].dueWords, "due 26 Dec");

  const second = await getContactMoney(service, tenantA, personA, {
    today: TODAY,
    currency: "USD",
    page: 2,
  });
  assert.equal(second.ok, true);
  if (second.ok) {
    assert.equal(second.data.rows.length, 4);
    assert.equal(second.data.rows[3].stateWords, "Void");
    assert.equal(second.data.hasMore, false);
  }
});

test("the contact money reader gives the empty block and never crosses businesses", async () => {
  const empty = await getContactMoney(service, tenantA, emptyPersonA, {
    today: TODAY,
    currency: "USD",
  });
  assert.equal(empty.ok, true);
  if (empty.ok) {
    assert.equal(empty.data.hasInvoices, false);
    assert.equal(empty.data.rows.length, 0);
    assert.equal(empty.data.invoicedCents, 0);
  }

  const crossedIntoA = await getContactMoney(service, tenantA, personB, {
    today: TODAY,
    currency: "USD",
  });
  assert.equal(crossedIntoA.ok, true);
  if (crossedIntoA.ok) assert.equal(crossedIntoA.data.hasInvoices, false);

  const crossedIntoB = await getContactMoney(service, tenantB, personA, {
    today: TODAY,
    currency: "USD",
  });
  assert.equal(crossedIntoB.ok, true);
  if (crossedIntoB.ok) assert.equal(crossedIntoB.data.hasInvoices, false);

  const ownB = await getContactMoney(service, tenantB, personB, {
    today: TODAY,
    currency: "USD",
  });
  assert.equal(ownB.ok, true);
  if (ownB.ok) {
    assert.equal(ownB.data.invoicedCents, 3000);
    assert.equal(ownB.data.rows.length, 1);
    assert.equal(ownB.data.rows[0].dueWords, "due today");
  }
});

test("an invoice marked paid today in the business zone counts today, from a real timestamp", async () => {
  const result = await getContactMoney(service, tenantA, handPersonA, {
    today: TODAY,
    currency: "USD",
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok) return;
  const data = result.data;

  assert.equal(data.invoicedCents, 3000);
  assert.equal(data.paidCents, 3000, "a hand-marked paid invoice adds its full total");
  assert.equal(data.lastPaymentOn, "2026-12-20", "paid_at reads as the Manila day, not the UTC one");
  assert.equal(data.rows.length, 1);
  assert.equal(data.rows[0].stateWords, "Paid");
});
