import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { PAYMENT_CONTACT_FILTER, parsePaymentContact, paymentListHref } = await import(
  "@/lib/payment-list"
);
const { paymentViewHref } = await import("@/lib/payments-views");

const migration = readFileSync(
  new URL("../supabase/migrations/20261228270000_payments_contact_filter.sql", import.meta.url),
  "utf8",
);

const ID = "3f6c2d1e-5b4a-4c8d-9e0f-1a2b3c4d5e6f";

test("the contact filter takes only a full client id", () => {
  assert.equal(parsePaymentContact(ID), ID);
  assert.equal(parsePaymentContact(` ${ID} `), ID);
  assert.equal(parsePaymentContact("ana-studio"), "");
  assert.equal(parsePaymentContact(""), "");
  assert.equal(parsePaymentContact(undefined), "");
  assert.equal(parsePaymentContact(42), "");
});

test("the payments link keeps the client and the words together", () => {
  const href = paymentListHref({ query: "rent", contactId: ID, page: 2 });
  const params = new URL(href, "http://x").searchParams;
  assert.equal(params.get("q"), "rent");
  assert.equal(params.get("contact"), ID);
  assert.equal(params.get("page"), "2");
});

test("a bad client id never reaches the URL", () => {
  assert.equal(paymentListHref({ contactId: "ana" }), "/payments");
});

test("the view switcher keeps the client filter", () => {
  const params = new URL(paymentViewHref({ view: "this-month", contactId: ID }), "http://x")
    .searchParams;
  assert.equal(params.get("contact"), ID);
  assert.equal(params.get("range"), "month");
});

test("the one read takes the client id, and only that id, inside the same rules", () => {
  assert.match(migration, /p_contact_id uuid default null/);
  const clause = "and (p_contact_id is null or i.contact_id = p_contact_id)";
  assert.equal(migration.split(clause).length - 1, 2, "list and strip share the clause");
  assert.equal(
    migration.split("i.state in ('sent', 'paid')").length - 1,
    2,
    "both read only sent and paid invoices",
  );
  assert.equal(
    migration.split("pay.refunded_at is null").length - 1,
    2,
    "both drop refunded money",
  );
  assert.doesNotMatch(migration, /i.contact_id is distinct from/);
});

// The live check needs the dev database; without it the rules above stand.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

test.skipIf(!url || !key)(
  "a client filter and the plain list narrowed by the same name agree",
  async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const supabase = createClient(url, key, { auth: { persistSession: false } });
    const { data: rows, error } = await supabase
      .from("customer_invoice_payments")
      .select("tenant_id, invoice:customer_invoices!inner(contact_id, contact:contacts(name))")
      .not("invoice.contact_id", "is", null)
      .limit(200);
    assert.equal(error, null, error?.message);
    const seen = new Map();
    for (const row of rows ?? []) {
      const invoice = Array.isArray(row.invoice) ? row.invoice[0] : row.invoice;
      const name = Array.isArray(invoice?.contact) ? invoice.contact[0]?.name : invoice?.contact?.name;
      if (!invoice?.contact_id || !name) continue;
      seen.set(`${row.tenant_id}:${invoice.contact_id}`, { tenantId: row.tenant_id, name });
    }
    assert.ok(seen.size > 0, "dev data holds at least one client with a payment");
    for (const [id, contact] of seen) {
      const contactId = id.split(":")[1];
      const [filtered, plain] = await Promise.all([
        supabase.rpc("list_payments_page", {
          p_tenant_id: contact.tenantId,
          p_contact_id: contactId,
          p_limit: 100,
          p_offset: 0,
        }),
        supabase.rpc("list_payments_page", {
          p_tenant_id: contact.tenantId,
          p_query: contact.name,
          p_limit: 100,
          p_offset: 0,
        }),
      ]);
      assert.equal(filtered.error, null, filtered.error?.message);
      assert.equal(plain.error, null, plain.error?.message);
      assert.equal(filtered.data.totalCents, plain.data.totalCents, contact.name);
      assert.equal(filtered.data.total, plain.data.total, contact.name);
      assert.deepEqual(
        filtered.data.rows.map((row) => row.id),
        plain.data.rows.map((row) => row.id),
        contact.name,
      );
    }
  },
  180000,
);

test("the filtered line names the client and offers the way back", () => {
  assert.equal(PAYMENT_CONTACT_FILTER.line("Ana Studio"), "Showing payments from Ana Studio.");
  assert.equal(PAYMENT_CONTACT_FILTER.showAll, "Show all payments");
  const cleared = paymentListHref({ query: "rent" });
  assert.equal(cleared, "/payments?q=rent");
});
