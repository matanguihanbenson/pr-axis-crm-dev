import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP dashboard-money test: Supabase environment is not set.");
} else {
  mock.module("server-only", () => ({}));

  const { getMoneyAtAGlance, getCompanyMoney } = await import("@/lib/db/money");
  const { listCustomerInvoices } = await import("@/lib/db/customer-invoices");
  const { MoneyCard } = await import("@/components/client/MoneyCard");
  const { CompanyMoneyBlock } = await import("@/components/client/company/CompanyMoneyBlock");
  const { MONEY, companyMoneyWords, daysLate, daysLateWords } = await import("@/lib/money-words");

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
  let companyA1;
  let companyA2;
  let companyA3;
  let invoice1;
  let invoice2;
  let invoice3;
  let invoice4;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Money QA ${label} ${stamp}`,
        slug: `money-qa-${label}-${stamp}`,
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
    const email = `money-${label}-${stamp}@example.com`;
    const password = `Money-${stamp}`;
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
        phone: `+1555${String(stamp).slice(-6)}${Math.floor(Math.random() * 9)}`,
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
    const state = options.state;
    const { data, error } = await service
      .from("customer_invoices")
      .insert({
        tenant_id: tenantId,
        number,
        company_id: options.companyId ?? null,
        contact_id: options.contactId ?? null,
        issue_date: "2026-11-01",
        due_date: options.dueDate,
        currency: "USD",
        state,
        total_cents: options.totalCents,
        sent_at: state === "sent" || state === "paid" ? "2026-11-01T00:00:00Z" : null,
        paid_at: state === "paid" ? "2026-12-01T00:00:00Z" : null,
        voided_at: state === "void" ? "2026-12-02T00:00:00Z" : null,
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

    companyA1 = await makeCompany(tenantA, `First Co ${stamp}`);
    companyA2 = await makeCompany(tenantA, `Second Co ${stamp}`);
    companyA3 = await makeCompany(tenantA, `Empty Co ${stamp}`);
    const contactA1 = await makeContact(tenantA, "Quinn Buyer", companyA1);
    const contactA2 = await makeContact(tenantA, "Riley Buyer", companyA2);
    const contactDraft = await makeContact(tenantA, "Draft Buyer", companyA1);
    const contactPaid = await makeContact(tenantA, "Paid Buyer", companyA1);

    invoice1 = await makeInvoice(tenantA, "MONEY-0001", {
      state: "sent",
      companyId: companyA1,
      contactId: contactA1,
      dueDate: "2026-12-11",
      totalCents: 400000,
    });
    await makePayment(tenantA, invoice1, 250000, "2026-12-15");

    invoice2 = await makeInvoice(tenantA, "MONEY-0002", {
      state: "sent",
      companyId: companyA2,
      contactId: contactA2,
      dueDate: "2026-12-14",
      totalCents: 100000,
    });

    invoice3 = await makeInvoice(tenantA, "MONEY-0003", {
      state: "sent",
      companyId: companyA1,
      dueDate: "2026-12-20",
      totalCents: 50000,
    });
    await makePayment(tenantA, invoice3, 10000, "2026-11-01");

    invoice4 = await makeInvoice(tenantA, "MONEY-0004", {
      state: "sent",
      companyId: companyA2,
      dueDate: "2026-12-25",
      totalCents: 30000,
    });

    const paidInvoice = await makeInvoice(tenantA, "MONEY-0005", {
      state: "paid",
      companyId: companyA1,
      contactId: contactPaid,
      dueDate: "2026-12-05",
      totalCents: 500000,
    });
    await makePayment(tenantA, paidInvoice, 500000, "2026-12-01");
    await makeInvoice(tenantA, "MONEY-0008", {
      state: "paid",
      companyId: companyA1,
      contactId: contactPaid,
      dueDate: "2026-12-04",
      totalCents: 150000,
    });

    await makeInvoice(tenantA, "MONEY-0006", {
      state: "draft",
      companyId: companyA1,
      contactId: contactDraft,
      dueDate: "2026-12-10",
      totalCents: 700000,
    });
    await makeInvoice(tenantA, "MONEY-0007", {
      state: "void",
      companyId: companyA1,
      dueDate: "2026-12-09",
      totalCents: 90000,
    });

    const companyB = await makeCompany(tenantB, `Other Co ${stamp}`);
    const contactB = await makeContact(tenantB, "Other Buyer", companyB);
    const invoiceB = await makeInvoice(tenantB, "MONEY-0001", {
      state: "sent",
      companyId: companyB,
      contactId: contactB,
      dueDate: "2026-12-01",
      totalCents: 600000,
    });
    await makePayment(tenantB, invoiceB, 100000, "2026-12-10");
  });

  afterAll(async () => {
    for (const client of clients) await client.auth.signOut();
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("the card adds only this business's sent invoices and excludes drafts and paid rows", async () => {
    const result = await getMoneyAtAGlance(clientA, tenantA, TODAY);
    assert.equal(result.ok, true, result.ok ? "" : JSON.stringify(result.error));
    if (!result.ok) return;
    const data = result.data;

    assert.equal(data.owedCents, 320000, "only sent unpaid balances count, not draft, paid or void");
    assert.equal(data.owedCount, 4);
    assert.equal(data.pastDueCents, 250000, "oldest two sent invoices are past due");
    assert.equal(data.pastDueCount, 2, "the draft is not past due and saved as owed");
    assert.equal(data.paidLast30Cents, 750000, "payments from the last 30 days add, older ones do not");
    assert.equal(data.hasInvoices, true);

    const other = await getMoneyAtAGlance(clientB, tenantB, TODAY);
    assert.equal(other.ok, true);
    if (other.ok) {
      assert.equal(other.data.owedCents, 500000, "the other business's payment lowers only its own balance");
      assert.equal(other.data.owedCount, 1);
      assert.equal(other.data.rows.some((row) => row.customerName === "Quinn Buyer"), false);
    }
  });

  test("the top three rows are the oldest due day first with names, balances and late words", async () => {
    const result = await getMoneyAtAGlance(clientA, tenantA, TODAY);
    assert.equal(result.ok, true);
    if (!result.ok) return;

    assert.deepEqual(
      result.data.rows.map((row) => row.id),
      [invoice1, invoice2, invoice3],
      "the fourth unpaid invoice is not on the card",
    );
    assert.equal(result.data.rows.some((row) => row.id === invoice4), false);
    assert.deepEqual(
      result.data.rows.map((row) => row.customerName),
      ["Quinn Buyer", "Riley Buyer", `First Co ${stamp}`],
      "the contact name wins, then the company name",
    );
    assert.deepEqual(result.data.rows.map((row) => row.owedCents), [150000, 100000, 40000]);
    assert.deepEqual(result.data.rows.map((row) => row.dueDate), [
      "2026-12-11",
      "2026-12-14",
      "2026-12-20",
    ]);
    assert.deepEqual(result.data.rows.map((row) => row.daysLate), [4, 1, 0]);
    assert.equal(result.data.rows[0].href, `/invoices/${invoice1}`);
    assert.equal(daysLateWords(4), "4 days late");
    assert.equal(daysLateWords(1), "1 day late");
    assert.equal(daysLate(TODAY, "2026-12-11"), 4);
    assert.equal(daysLate(TODAY, "2026-12-20"), 0);
  });

  test("the company block counts only that company's sent invoices and the list filters by company", async () => {
    const first = await getCompanyMoney(clientA, tenantA, companyA1, TODAY);
    assert.equal(first.ok, true);
    if (first.ok) {
      assert.equal(first.data.owedCents, 190000, "first company owes invoice 1 and invoice 3 only");
      assert.equal(first.data.owedCount, 2);
      assert.equal(first.data.hasInvoices, true);
    }
    const second = await getCompanyMoney(clientA, tenantA, companyA2, TODAY);
    assert.equal(second.ok, true);
    if (second.ok) {
      assert.equal(second.data.owedCents, 130000);
      assert.equal(second.data.owedCount, 2);
    }
    const empty = await getCompanyMoney(clientA, tenantA, companyA3, TODAY);
    assert.equal(empty.ok, true);
    if (empty.ok) {
      assert.equal(empty.data.owedCents, 0);
      assert.equal(empty.data.owedCount, 0);
      assert.equal(empty.data.hasInvoices, false);
    }
    const other = await getCompanyMoney(clientB, tenantB, companyA1, TODAY);
    assert.equal(other.ok, true);
    if (other.ok) {
      assert.equal(other.data.owedCents, 0, "another business's company filter reads nothing");
      assert.equal(other.data.hasInvoices, false);
    }

    const filtered = await listCustomerInvoices(clientA, tenantA, TODAY, {
      state: "sent",
      companyId: companyA1,
    });
    assert.equal(filtered.ok, true);
    if (filtered.ok) {
      assert.deepEqual(
        filtered.data.rows.map((row) => row.id).sort(),
        [invoice1, invoice3].sort(),
        "the filtered invoice list shows only this company's sent invoices",
      );
    }
  });

  test("the card renders the numbers in order and the three rows, and empty states show no zero debt", () => {
    return getMoneyAtAGlance(clientA, tenantA, TODAY).then((result) => {
      assert.equal(result.ok, true);
      if (!result.ok) return;
      const html = renderToStaticMarkup(
        createElement(MoneyCard, { data: result.data, currency: "USD" }),
      );
      const stillOwedAt = html.indexOf(MONEY.stillOwed);
      const countAt = html.indexOf(MONEY.unpaidInvoices);
      const pastDueAt = html.indexOf(MONEY.pastDue);
      const paidAt = html.indexOf(MONEY.paidLast30);
      assert.ok(stillOwedAt >= 0 && countAt > stillOwedAt);
      assert.ok(pastDueAt > countAt && paidAt > pastDueAt, "stats follow the asked order");
      assert.match(html, /\$3,200/);
      assert.match(html, /\$2,500/);
      assert.match(html, /\$7,500/);
      assert.match(html, /Quinn Buyer/);
      assert.match(html, /Riley Buyer/);
      assert.match(html, /4 days late/);
      assert.match(html, /1 day late/);
      assert.match(html, new RegExp(`href="/invoices/${invoice1}"`));
      assert.doesNotMatch(html, /Draft Buyer/, "a draft invoice is not listed");
      assert.doesNotMatch(html, /Paid Buyer/, "a paid invoice is not listed");

      const emptyUnpaid = renderToStaticMarkup(
        createElement(MoneyCard, {
          data: {
            owedCents: 0,
            owedCount: 0,
            pastDueCents: 0,
            pastDueCount: 0,
            paidLast30Cents: 0,
            hasInvoices: true,
            rows: [],
          },
          currency: "USD",
        }),
      );
      assert.match(emptyUnpaid, new RegExp(MONEY.nothingUnpaid.replace(".", "\\.")));
      assert.match(emptyUnpaid, /Send an invoice/);
      assert.match(emptyUnpaid, /href="\/quotes\?status=accepted"/);
      assert.doesNotMatch(emptyUnpaid, /\$0/, "no zero looks like a debt");
      assert.doesNotMatch(emptyUnpaid, new RegExp(MONEY.noInvoices.replace(".", "\\.")));

      const noInvoices = renderToStaticMarkup(
        createElement(MoneyCard, {
          data: {
            owedCents: 0,
            owedCount: 0,
            pastDueCents: 0,
            pastDueCount: 0,
            paidLast30Cents: 0,
            hasInvoices: false,
            rows: [],
          },
          currency: "USD",
        }),
      );
      assert.match(noInvoices, new RegExp(MONEY.noInvoices.replace(".", "\\.")));
      assert.match(noInvoices, /Send an invoice/);
      assert.doesNotMatch(noInvoices, new RegExp(MONEY.nothingUnpaid.replace(".", "\\.")));
    });
  });

  test("the company block renders one owed line and quiet empty lines", () => {
    assert.equal(
      companyMoneyWords(190000, 2, true, "USD"),
      "$1,900 still owed across 2 invoices.",
    );
    const owedHtml = renderToStaticMarkup(
      createElement(CompanyMoneyBlock, {
        companyId: companyA1,
        owedCents: 190000,
        owedCount: 2,
        hasInvoices: true,
        currency: "USD",
      }),
    );
    assert.match(owedHtml, /\$1,900 still owed across 2 invoices\./);
    assert.match(owedHtml, new RegExp(`href="/invoices\\?company=${companyA1}"`));
    assert.match(owedHtml, /Open invoices/);

    const nothingOwed = renderToStaticMarkup(
      createElement(CompanyMoneyBlock, {
        companyId: companyA1,
        owedCents: 0,
        owedCount: 0,
        hasInvoices: true,
        currency: "USD",
      }),
    );
    assert.match(nothingOwed, /Nothing is owed on this company(?:'|&#x27;)s invoices\./);
    assert.doesNotMatch(nothingOwed, /\$0/);

    const noInvoices = renderToStaticMarkup(
      createElement(CompanyMoneyBlock, {
        companyId: companyA3,
        owedCents: 0,
        owedCount: 0,
        hasInvoices: false,
        currency: "USD",
      }),
    );
    assert.match(noInvoices, /No invoices for this company yet\./);
    assert.doesNotMatch(noInvoices, /\$0/);
  });
}
