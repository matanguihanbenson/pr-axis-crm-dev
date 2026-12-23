import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP dashboard-money-month-db test: Supabase environment is not set.");
} else {
  mock.module("server-only", () => ({}));

  const { getMoneyThisMonth } = await import("@/lib/db/money-month");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const TODAY = "2026-12-15";
  const tenants = [];
  const users = [];
  const clients = [];
  let tenantA;
  let tenantB;
  let clientA;
  let clientB;
  let companyA;
  let contactA;
  let companyB;
  let contactB;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Money month QA ${label} ${stamp}`,
        slug: `money-month-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "UTC",
        currency_code: "USD",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function makeUser(tenantId, label) {
    const email = `money-month-${label}-${stamp}@example.com`;
    const password = `MoneyMonth-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({ tenant_id: tenantId, active_tenant_id: tenantId })
      .eq("id", created.data.user.id);
    assert.equal(profile.error, null, String(profile.error));
    const signed = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await signed.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, String(signIn.error));
    clients.push(signed);
    return signed;
  }

  async function makeCompany(tenantId, name) {
    const { data, error } = await service
      .from("companies")
      .insert({ tenant_id: tenantId, name })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeContact(tenantId, name, companyId) {
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name,
        phone: `+1556${String(stamp).slice(-6)}${Math.floor(Math.random() * 9)}`,
        email: `${name.split(" ")[0].toLowerCase()}-${stamp}@example.com`,
        source: "manual",
        company_id: companyId,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeInvoice(tenantId, number, options) {
    const { data, error } = await service
      .from("customer_invoices")
      .insert({
        tenant_id: tenantId,
        number,
        company_id: options.companyId ?? null,
        contact_id: options.contactId ?? null,
        issue_date: options.issueDate,
        due_date: options.dueDate,
        currency: "USD",
        state: options.state,
        total_cents: options.totalCents,
        sent_at: options.state === "sent" || options.state === "paid" ? `${options.issueDate}T00:00:00Z` : null,
        paid_at:
          options.paidAt ?? (options.state === "paid" ? `${options.issueDate}T00:00:00Z` : null),
        voided_at: options.state === "void" ? `${options.issueDate}T00:00:00Z` : null,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makePayment(tenantId, invoiceId, amountCents, paidOn) {
    const { error } = await service.from("customer_invoice_payments").insert({
      tenant_id: tenantId,
      invoice_id: invoiceId,
      amount_cents: amountCents,
      paid_on: paidOn,
      method: "bank_transfer",
    });
    assert.equal(error, null, String(error));
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    clientA = await makeUser(tenantA, "a");
    clientB = await makeUser(tenantB, "b");
    companyA = await makeCompany(tenantA, `Month Co ${stamp}`);
    contactA = await makeContact(tenantA, "Month Buyer", companyA);
    companyB = await makeCompany(tenantB, `Other Month Co ${stamp}`);
    contactB = await makeContact(tenantB, "Other Month Buyer", companyB);

    const partPaid = await makeInvoice(tenantA, "MONTH-0001", {
      state: "sent",
      companyId: companyA,
      contactId: contactA,
      issueDate: "2026-12-01",
      dueDate: "2026-12-20",
      totalCents: 40000,
    });
    await makePayment(tenantA, partPaid, 10000, "2026-12-05");

    const paidByPayments = await makeInvoice(tenantA, "MONTH-0002", {
      state: "paid",
      companyId: companyA,
      contactId: contactA,
      issueDate: "2026-12-10",
      dueDate: "2026-12-14",
      totalCents: 20000,
    });
    await makePayment(tenantA, paidByPayments, 20000, "2026-12-10");

    await makeInvoice(tenantA, "MONTH-0003", {
      state: "draft",
      companyId: companyA,
      contactId: contactA,
      issueDate: "2026-12-11",
      dueDate: "2026-12-12",
      totalCents: 70000,
    });
    await makeInvoice(tenantA, "MONTH-0004", {
      state: "void",
      companyId: companyA,
      contactId: contactA,
      issueDate: "2026-12-12",
      dueDate: "2026-12-12",
      totalCents: 9000,
    });

    const lastMonth = await makeInvoice(tenantA, "MONTH-0005", {
      state: "sent",
      companyId: companyA,
      contactId: contactA,
      issueDate: "2026-11-15",
      dueDate: "2026-11-20",
      totalCents: 30000,
    });
    await makePayment(tenantA, lastMonth, 5000, "2026-11-20");

    // Marked paid by hand at 10:00 on 15 Dec in Manila, saved as a real
    // timestamp, so the card must count it today and not tomorrow.
    await makeInvoice(tenantA, "MONTH-0006", {
      state: "paid",
      companyId: companyA,
      contactId: contactA,
      issueDate: "2026-12-14",
      dueDate: "2026-12-14",
      totalCents: 12000,
      paidAt: "2026-12-15T02:00:00Z",
    });

    const other = await makeInvoice(tenantB, "MONTH-0001", {
      state: "sent",
      companyId: companyB,
      contactId: contactB,
      issueDate: "2026-12-02",
      dueDate: "2026-12-19",
      totalCents: 500000,
    });
    await makePayment(tenantB, other, 100000, "2026-12-02");
  });

  afterAll(async () => {
    for (const client of clients) await client.auth.signOut();
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("the reader returns this month's totals, the next unpaid rows and six months for one business only", async () => {
    const result = await getMoneyThisMonth(clientA, tenantA, TODAY, "Asia/Manila");
    assert.equal(result.ok, true, result.ok ? "" : JSON.stringify(result.error));
    if (!result.ok) return;
    const data = result.data;

    assert.equal(data.invoicedCents, 72000, "sent and paid invoices issued this month only");
    assert.equal(
      data.paidCents,
      42000,
      "recorded payments this month plus the invoice marked paid today",
    );
    assert.equal(data.owedCents, 55000, "sent balances include last month's unpaid invoice");
    assert.equal(data.hasInvoices, true);
    assert.equal(data.rows.length, 2, "only the two sent unpaid invoices are listed");
    assert.equal(data.rows[0]?.customerName, "Month Buyer");
    assert.equal(data.rows[0]?.owedCents, 25000, "the oldest due day shows its remaining balance");
    assert.match(data.rows[0]?.dueWords ?? "", /25 days late/);
    assert.equal(data.rows[1]?.owedCents, 30000, "the part payment shows only the remaining balance");
    assert.equal(data.rows[1]?.dueWords, "due 20 Dec");
    assert.deepEqual(
      data.months.map((month) => [month.label, month.paidCents]),
      [
        ["Jul", 0],
        ["Aug", 0],
        ["Sep", 0],
        ["Oct", 0],
        ["Nov", 5000],
        ["Dec", 42000],
      ],
    );

    const other = await getMoneyThisMonth(clientB, tenantB, TODAY, "Asia/Manila");
    assert.equal(other.ok, true);
    if (other.ok) {
      assert.equal(other.data.invoicedCents, 500000);
      assert.equal(other.data.paidCents, 100000);
      assert.equal(other.data.owedCents, 400000);
      assert.equal(other.data.rows.length, 1);
      assert.equal(other.data.rows[0]?.customerName, "Other Month Buyer");
      assert.equal(other.data.months.some((month) => month.paidCents === 5000), false);
      assert.equal(other.data.rows.some((row) => row.customerName === "Month Buyer"), false);
    }
  });
}
