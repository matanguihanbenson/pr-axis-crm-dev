import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";

/**
 * The Payments money insights: the month strip and its change, the Still owing
 * block with zero, one and several overdue invoices, the month and method
 * filters, and tenant scope. The database checks run signed in when the
 * Supabase environment is set.
 */

mock.module("server-only", () => ({}));

const {
  PAYMENT_FILTER_COPY,
  PAYMENT_OVERDUE_COPY,
  PAYMENT_STRIP_COPY,
  parsePaymentMonth,
  paymentListHref,
  paymentMonthBounds,
  paymentMonthChange,
  paymentMonthOptions,
  paymentOverdueLine,
  paymentShowingWords,
  paymentStripTiles,
} = await import("@/lib/payment-list");
const { StillOwingCard } = await import("@/components/client/payments/StillOwingCard");
const { INVOICE_LIST_EMPTY } = await import("@/lib/invoice-list");

test("the month filter parses, bounds, lists months, and stays in the address", () => {
  assert.equal(parsePaymentMonth("2026-11"), "2026-11");
  assert.equal(parsePaymentMonth(" 2026-01 "), "2026-01");
  assert.equal(parsePaymentMonth("2026-13"), "");
  assert.equal(parsePaymentMonth("2026-1"), "");
  assert.equal(parsePaymentMonth("November 2026"), "");
  assert.equal(parsePaymentMonth(undefined), "");

  assert.deepEqual(paymentMonthBounds("2026-02"), { from: "2026-02-01", to: "2026-02-28" });
  assert.deepEqual(paymentMonthBounds("2024-02"), { from: "2024-02-01", to: "2024-02-29" });
  assert.deepEqual(paymentMonthBounds("2026-12"), { from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual(paymentMonthBounds("bad"), { from: "", to: "" });

  const months = paymentMonthOptions("2026-12-20");
  assert.equal(months.length, 12);
  assert.deepEqual(months[0], { value: "2026-12", label: "December 2026" });
  assert.deepEqual(months[11], { value: "2026-01", label: "January 2026" });
  const withSelected = paymentMonthOptions("2026-12-20", "2025-06");
  assert.equal(withSelected.length, 13);
  assert.equal(withSelected[0].value, "2026-12");
  assert.ok(withSelected.some((entry) => entry.value === "2025-06" && entry.label === "June 2025"));

  assert.equal(PAYMENT_FILTER_COPY.monthLabel, "Month");
  assert.equal(PAYMENT_FILTER_COPY.allMonths, "All months");
  assert.equal(paymentShowingWords("", "2026-11"), "Showing: November 2026");
  assert.equal(paymentShowingWords("quarter", "2026-11"), "Showing: November 2026");
  assert.equal(paymentShowingWords("quarter"), "Showing: This quarter");
  assert.equal(paymentShowingWords("last-month"), "Showing: Last month");

  assert.equal(
    paymentListHref({ query: "Ana", month: "2026-11", method: "cash", page: 2 }),
    "/payments?q=Ana&month=2026-11&method=cash&page=2",
  );
  assert.equal(
    paymentListHref({ month: "2026-11", range: "month", from: "2026-12-01", to: "2026-12-31" }),
    "/payments?month=2026-11",
    "a chosen month wins over a named range and date boxes",
  );
  assert.equal(
    paymentListHref({ month: "bad", range: "month", from: "2026-12-01", to: "2026-12-31" }),
    "/payments?range=month&from=2026-12-01&to=2026-12-31",
  );
  assert.equal(paymentListHref({ month: "bad" }), "/payments");
  assert.equal(
    paymentListHref({ method: "cash", month: "2026-11" }),
    "/payments?month=2026-11&method=cash",
  );
});

test("the month strip shows both months and the signed change between them", () => {
  assert.deepEqual(paymentMonthChange(100000, 80000), { deltaCents: 20000, direction: "up" });
  assert.deepEqual(paymentMonthChange(80000, 100000), { deltaCents: -20000, direction: "down" });
  assert.deepEqual(paymentMonthChange(50000, 50000), { deltaCents: 0, direction: "same" });

  const up = paymentStripTiles(
    { thisMonthCents: 100000, lastMonthCents: 80000 },
    { showMoney: true, currency: "USD" },
  );
  assert.deepEqual(up, [
    {
      key: "this-month",
      label: "Received this month",
      value: "$1,000.00",
      detail: null,
    },
    {
      key: "last-month",
      label: "Received last month",
      value: "$800.00",
      detail: null,
    },
    {
      key: "change",
      label: "Change from last month",
      value: "+$200.00",
      detail: "25% more than last month",
    },
  ]);

  const down = paymentStripTiles(
    { thisMonthCents: 80000, lastMonthCents: 100000 },
    { showMoney: true, currency: "USD" },
  );
  assert.equal(down[2].value, "-$200.00");
  assert.equal(down[2].detail, "20% less than last month");

  const same = paymentStripTiles(
    { thisMonthCents: 50000, lastMonthCents: 50000 },
    { showMoney: true, currency: "USD" },
  );
  assert.equal(same[2].value, "$0.00");
  assert.equal(same[2].detail, "Same as last month");

  const noLastMonth = paymentStripTiles(
    { thisMonthCents: 25000, lastMonthCents: 0 },
    { showMoney: true, currency: "USD" },
  );
  assert.equal(noLastMonth[2].value, "+$250.00");
  assert.equal(noLastMonth[2].detail, "No payments last month");

  const bothEmpty = paymentStripTiles(
    { thisMonthCents: 0, lastMonthCents: 0 },
    { showMoney: true, currency: "USD" },
  );
  assert.equal(bothEmpty[2].value, "$0.00");
  assert.equal(bothEmpty[2].detail, "Same as last month");

  const nearlySame = paymentStripTiles(
    { thisMonthCents: 100001, lastMonthCents: 100000 },
    { showMoney: true, currency: "USD" },
  );
  assert.equal(nearlySame[2].value, "+$0.01");
  assert.equal(nearlySame[2].detail, "About the same as last month");

  const failed = paymentStripTiles(null, { showMoney: true, currency: "USD" });
  assert.equal(failed.length, 3);
  for (const tile of failed) {
    assert.equal(tile.value, "Could not load");
    assert.equal(tile.detail, null);
  }

  const hidden = paymentStripTiles(
    { thisMonthCents: 100000, lastMonthCents: 80000 },
    { showMoney: false, currency: "USD" },
  );
  for (const tile of hidden) {
    assert.equal(tile.value, PAYMENT_STRIP_COPY.hiddenMoney);
    assert.equal(tile.detail, null);
  }
});

test("the overdue line and Still owing card cover failed, zero, one and several invoices", () => {
  assert.equal(paymentOverdueLine(2, 250000, "USD"), "$2,500 unpaid on 2 overdue invoices.");
  assert.equal(paymentOverdueLine(1, 100000, "USD"), "$1,000 unpaid on 1 overdue invoice.");
  assert.equal(PAYMENT_OVERDUE_COPY.title, "Still owing");

  const failed = renderToStaticMarkup(
    createElement(StillOwingCard, { overdue: null, currency: "USD" }),
  );
  assert.match(failed, /Still owing/);
  assert.match(failed, /Could not load/);
  assert.doesNotMatch(failed, /No invoices are overdue/);
  assert.doesNotMatch(failed, /href="\/invoices\//);

  const hidden = renderToStaticMarkup(
    createElement(StillOwingCard, { overdue: null, currency: "USD", showMoney: false }),
  );
  assert.match(hidden, /Still owing/);
  assert.match(hidden, new RegExp(PAYMENT_STRIP_COPY.hiddenMoney.replace(".", "\\.")));
  assert.doesNotMatch(hidden, /Could not load/);
  assert.doesNotMatch(hidden, /href="\/invoices\//);

  const none = renderToStaticMarkup(
    createElement(StillOwingCard, {
      overdue: { count: 0, totalCents: 0, rows: [] },
      currency: "USD",
    }),
  );
  assert.match(none, /Still owing/);
  assert.match(none, new RegExp(INVOICE_LIST_EMPTY.overdue.replace(".", "\\.")));
  assert.doesNotMatch(none, /\$0/);
  assert.doesNotMatch(none, /href="\/invoices\//);

  const one = renderToStaticMarkup(
    createElement(StillOwingCard, {
      overdue: {
        count: 1,
        totalCents: 100000,
        rows: [
          {
            id: "invoice-1",
            number: "INV-1001",
            customerName: "Acme Co",
            owedCents: 100000,
            dueDate: "2026-12-01",
            daysLate: 19,
          },
        ],
      },
      currency: "USD",
    }),
  );
  assert.match(one, /\$1,000 unpaid on 1 overdue invoice\./);
  assert.match(one, /href="\/invoices\/invoice-1"/);
  assert.match(one, /INV-1001/);
  assert.match(one, /Acme Co/);
  assert.match(one, /Due Dec 1, 2026/);
  assert.match(one, /19 days late/);
  assert.match(one, /\$1,000/);
  assert.doesNotMatch(one, /No invoices are overdue/);

  const several = renderToStaticMarkup(
    createElement(StillOwingCard, {
      overdue: {
        count: 4,
        totalCents: 600000,
        rows: [
          {
            id: "invoice-1",
            number: "INV-1001",
            customerName: "Acme Co",
            owedCents: 100000,
            dueDate: "2026-12-01",
            daysLate: 19,
          },
          {
            id: "invoice-2",
            number: "INV-1002",
            customerName: null,
            owedCents: 150000,
            dueDate: "2026-12-05",
            daysLate: 15,
          },
          {
            id: "invoice-3",
            number: "INV-1003",
            customerName: "Harbor Co",
            owedCents: 300000,
            dueDate: "2026-12-10",
            daysLate: 10,
          },
        ],
      },
      currency: "USD",
    }),
  );
  assert.match(several, /\$6,000 unpaid on 4 overdue invoices\./);
  assert.equal((several.match(/href="\/invoices\//g) ?? []).length, 3);
  assert.ok(several.indexOf("INV-1001") < several.indexOf("INV-1002"));
  assert.ok(several.indexOf("INV-1002") < several.indexOf("INV-1003"));
  assert.match(several, /No customer/);
  assert.match(several, /15 days late/);
  assert.match(several, /\$1,500/);
  assert.match(several, /\$3,000/);
});

test("the Payments page wires the strip, Still owing, month filter and partial failures", () => {
  const page = readFileSync("app/(client)/payments/page.tsx", "utf8");
  const filters = readFileSync("components/client/payments/PaymentsFilters.tsx", "utf8");
  const card = readFileSync("components/client/payments/StillOwingCard.tsx", "utf8");
  const db = readFileSync("lib/db/customer-payments.ts", "utf8");
  const moneyDb = readFileSync("lib/db/money.ts", "utf8");

  assert.match(page, /parsePaymentMonth\(params\.month\)/);
  assert.match(page, /paymentMonthBounds\(month\)/);
  assert.match(page, /const \[payments, invoiceNumber, strip, overdue\] = await Promise\.all/);
  assert.match(page, /readPaymentsOverdue\(supabase, tenant\.id, today\)/);
  assert.match(page, /paymentStripTiles\(stripData, \{ showMoney, currency \}\)/);
  assert.match(page, /<StillOwingCard overdue=\{overdueData\}/);
  assert.match(page, /if \(!strip\.ok\) \{\s*await logPageFailure\(strip\.error/);
  assert.match(page, /if \(!overdue\.ok\) \{\s*await logPageFailure\(overdue\.error/);
  assert.match(page, /paymentShowingWords\(range, month\)/);
  assert.match(page, /invoiceId, range, month, page: nextPage/);
  assert.doesNotMatch(
    page,
    /if \(!strip\.ok\) \{\s*return \(\s*<PanelError/,
    "a failed strip must leave the rest of the page working",
  );

  assert.match(filters, /PAYMENT_FILTER_COPY\.monthLabel/);
  assert.match(filters, /PAYMENT_FILTER_COPY\.allMonths/);
  assert.match(filters, /month: value \|\| null, range: null, from: null, to: null/);
  assert.match(filters, /range: null, month: null/);
  assert.match(filters, /isActive: !month &&/);
  assert.match(filters, /href="\/payments"/);

  assert.match(card, /PAYMENT_STRIP_COPY\.couldNotLoad/);
  assert.match(card, /PAYMENT_STRIP_COPY\.hiddenMoney/);
  assert.match(card, /INVOICE_LIST_EMPTY\.overdue/);
  assert.match(card, /href=\{`\/invoices\/\$\{row\.id\}`\}/);
  assert.match(card, /min-h-11/);

  assert.match(db, /export async function readPaymentsOverdue/);
  assert.match(db, /getMoneyAtAGlance\(supabase, tenantId, today\)/);
  assert.match(db, /\.filter\(\(row\) => row\.daysLate > 0\)[\s\S]*?\.slice\(0, 3\)/);
  assert.match(db, /payments_strip_summary returned no row/);
  assert.match(moneyDb, /customer_invoice_money_summary returned no row/);
});

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP payments-insights database test: Supabase environment is not set.");
} else {
  const { listPayments, readPaymentsOverdue, readPaymentsStrip } = await import(
    "@/lib/db/customer-payments"
  );

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const stamp = Date.now();
  const TODAY = "2026-12-20";
  const tenants = [];
  const users = [];
  const clients = [];

  let tenantA;
  let tenantB;
  let tenantC;
  let clientA;
  let clientB;
  let clientC;
  let invAOver1;
  let invAOver2;
  let invAOver3;
  let invAOver4;
  let invAFuture;
  let invADraftOver;
  let invAVoidOver;
  let invAPaidOver;
  let invASettledSent;
  let invAMonthPaid;
  let invBNotDue;
  let invBDraft;
  let invCNoneOne;
  let invCNoneTwo;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Payments Insights QA ${label} ${stamp}`,
        slug: `payments-insights-qa-${label}-${stamp}`,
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
    const email = `payments-insights-${label}-${stamp}@example.com`;
    const password = `Payments-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({
        tenant_id: tenantId,
        active_tenant_id: tenantId,
        full_name: `Owner ${label.toUpperCase()}`,
      })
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
        phone: `+1555${String(stamp).slice(-5)}${Math.floor(Math.random() * 9)}`,
        email: `${name.split(" ")[0].toLowerCase()}-${stamp}-${Math.floor(Math.random() * 9999)}@example.com`,
        source: "manual",
        company_id: companyId ?? null,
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
        contact_id: options.contactId ?? null,
        company_id: options.companyId ?? null,
        issue_date: "2026-11-01",
        due_date: options.dueDate,
        total_cents: options.totalCents,
        currency: options.currency ?? "USD",
        state,
        sent_at: state === "sent" || state === "paid" ? "2026-11-01T00:00:00.000Z" : null,
        paid_at: state === "paid" ? "2026-12-01T00:00:00.000Z" : null,
        voided_at: state === "void" ? "2026-12-02T00:00:00.000Z" : null,
      })
      .select("id, number")
      .single();
    assert.equal(error, null, String(error));
    return data;
  }

  async function makePayment(tenantId, invoiceId, amountCents, paidOn, method, recordedBy = null) {
    const { data, error } = await service
      .from("customer_invoice_payments")
      .insert({
        tenant_id: tenantId,
        invoice_id: invoiceId,
        amount_cents: amountCents,
        paid_on: paidOn,
        method,
        recorded_by: recordedBy,
        created_at: `${paidOn}T12:00:00.000Z`,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    tenantC = await makeTenant("c");
    clientA = await makeUser(tenantA, "a");
    clientB = await makeUser(tenantB, "b");
    clientC = await makeUser(tenantC, "c");

    const acme = await makeCompany(tenantA, `Acme Overdue ${stamp}`);
    const harbor = await makeCompany(tenantA, `Harbor Overdue ${stamp}`);
    const alice = await makeContact(tenantA, `Alice Buyer ${stamp}`, acme);
    const bob = await makeContact(tenantA, `Bob Buyer ${stamp}`, harbor);

    invAOver1 = await makeInvoice(tenantA, `QA-${stamp}-O1`, {
      state: "sent",
      contactId: alice,
      companyId: acme,
      dueDate: "2026-12-01",
      totalCents: 100000,
    });
    invAOver2 = await makeInvoice(tenantA, `QA-${stamp}-O2`, {
      state: "sent",
      contactId: bob,
      companyId: harbor,
      dueDate: "2026-12-05",
      totalCents: 200000,
    });
    await makePayment(tenantA, invAOver2.id, 50000, "2026-12-10", "cash", users[0]);
    invAOver3 = await makeInvoice(tenantA, `QA-${stamp}-O3`, {
      state: "sent",
      companyId: acme,
      dueDate: "2026-12-10",
      totalCents: 300000,
    });
    invAOver4 = await makeInvoice(tenantA, `QA-${stamp}-O4`, {
      state: "sent",
      dueDate: "2026-12-12",
      totalCents: 50000,
    });
    invAFuture = await makeInvoice(tenantA, `QA-${stamp}-FUTURE`, {
      state: "sent",
      contactId: alice,
      companyId: acme,
      dueDate: "2026-12-25",
      totalCents: 40000,
    });
    invADraftOver = await makeInvoice(tenantA, `QA-${stamp}-DRAFT`, {
      state: "draft",
      contactId: alice,
      companyId: acme,
      dueDate: "2026-12-01",
      totalCents: 900000,
    });
    invAVoidOver = await makeInvoice(tenantA, `QA-${stamp}-VOID`, {
      state: "void",
      contactId: alice,
      companyId: acme,
      dueDate: "2026-12-01",
      totalCents: 800000,
    });
    invAPaidOver = await makeInvoice(tenantA, `QA-${stamp}-PAIDOVER`, {
      state: "paid",
      contactId: alice,
      companyId: acme,
      dueDate: "2026-12-01",
      totalCents: 700000,
    });
    invASettledSent = await makeInvoice(tenantA, `QA-${stamp}-SETTLED`, {
      state: "sent",
      contactId: alice,
      companyId: acme,
      dueDate: "2026-12-02",
      totalCents: 60000,
    });
    await makePayment(tenantA, invASettledSent.id, 60000, "2026-11-20", "bank_transfer", users[0]);
    invAMonthPaid = await makeInvoice(tenantA, `QA-${stamp}-MONTH`, {
      state: "paid",
      contactId: bob,
      companyId: harbor,
      dueDate: "2026-12-15",
      totalCents: 130000,
    });
    await makePayment(tenantA, invAMonthPaid.id, 50000, "2026-12-15", "bank_transfer", users[0]);
    await makePayment(tenantA, invAMonthPaid.id, 80000, "2026-11-15", "card", users[0]);
    await makePayment(tenantA, invADraftOver.id, 9000, "2026-12-12", "cash");
    await makePayment(tenantA, invAVoidOver.id, 8000, "2026-12-12", "cash");

    const betaCo = await makeCompany(tenantB, `Beta Overdue ${stamp}`);
    const cara = await makeContact(tenantB, `Cara Buyer ${stamp}`, betaCo);
    invBNotDue = await makeInvoice(tenantB, `QA-${stamp}-BDUE`, {
      state: "sent",
      contactId: cara,
      companyId: betaCo,
      dueDate: "2026-12-28",
      totalCents: 50000,
    });
    invBDraft = await makeInvoice(tenantB, `QA-${stamp}-BDRAFT`, {
      state: "draft",
      contactId: cara,
      companyId: betaCo,
      dueDate: "2026-12-01",
      totalCents: 90000,
    });
    const invBOver = await makeInvoice(tenantB, `QA-${stamp}-BOVER`, {
      state: "sent",
      contactId: cara,
      companyId: betaCo,
      dueDate: "2026-12-08",
      totalCents: 200000,
    });
    const invBPaid = await makeInvoice(tenantB, `QA-${stamp}-BPAID`, {
      state: "paid",
      contactId: cara,
      companyId: betaCo,
      dueDate: "2026-12-05",
      totalCents: 30000,
    });
    await makePayment(tenantB, invBPaid.id, 30000, "2026-12-05", "cash", users[1]);
    // Keep the one-overdue fixture explicit for the assertion below.
    assert.ok(invBOver.id);
    assert.ok(invBNotDue.id);
    assert.ok(invBDraft.id);

    const cDraft = await makeInvoice(tenantC, `QA-${stamp}-CDRAFT`, {
      state: "draft",
      dueDate: "2026-12-01",
      totalCents: 100000,
    });
    const cPaid = await makeInvoice(tenantC, `QA-${stamp}-CPAID`, {
      state: "paid",
      dueDate: "2026-12-01",
      totalCents: 40000,
    });
    invCNoneOne = await makeInvoice(tenantC, `QA-${stamp}-CFUTURE`, {
      state: "sent",
      dueDate: "2026-12-28",
      totalCents: 70000,
    });
    invCNoneTwo = await makeInvoice(tenantC, `QA-${stamp}-CNOTDUE`, {
      state: "sent",
      dueDate: "2027-01-05",
      totalCents: 80000,
    });
    assert.ok(cDraft.id && cPaid.id);
  });

  afterAll(async () => {
    for (const client of clients) await client.auth.signOut();
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("month totals and the change come from this business's recorded payments", async () => {
    const strip = await readPaymentsStrip(clientA, tenantA, {
      currency: "USD",
      thisFrom: "2026-12-01",
      thisTo: "2026-12-31",
      lastFrom: "2026-11-01",
      lastTo: "2026-11-30",
    });
    assert.equal(strip.ok, true, strip.ok ? "" : JSON.stringify(strip.error));
    if (!strip.ok) return;

    assert.equal(strip.data.thisMonthCents, 100000, "only the two December payments on sent or paid invoices");
    assert.equal(strip.data.lastMonthCents, 140000, "the November payments on sent or paid invoices");
    assert.equal(strip.data.count, 4, "draft, void and zero-payment paid invoices stay out");
    assert.equal(strip.data.totalCents, 240000);

    const tiles = paymentStripTiles(strip.data, { showMoney: true, currency: "USD" });
    assert.equal(tiles[0].value, "$1,000.00");
    assert.equal(tiles[1].value, "$1,400.00");
    assert.equal(tiles[2].value, "-$400.00");
    assert.equal(tiles[2].detail, "29% less than last month");

    const otherCurrency = await readPaymentsStrip(clientA, tenantA, {
      currency: "PHP",
      thisFrom: "2026-12-01",
      thisTo: "2026-12-31",
      lastFrom: "2026-11-01",
      lastTo: "2026-11-30",
    });
    assert.equal(otherCurrency.ok, true);
    if (otherCurrency.ok) assert.equal(otherCurrency.data.thisMonthCents, 0);
  });

  test("Still owing counts every overdue sent invoice and lists the three oldest", async () => {
    const overdue = await readPaymentsOverdue(clientA, tenantA, TODAY);
    assert.equal(overdue.ok, true, overdue.ok ? "" : JSON.stringify(overdue.error));
    if (!overdue.ok) return;

    assert.equal(overdue.data.count, 4, "the future, draft, void and paid invoices are not overdue");
    assert.equal(overdue.data.totalCents, 600000, "unpaid balances on the four overdue sent invoices");
    assert.deepEqual(
      overdue.data.rows.map((row) => row.id),
      [invAOver1.id, invAOver2.id, invAOver3.id],
      "three oldest overdue invoices, not the fourth",
    );
    assert.deepEqual(
      overdue.data.rows.map((row) => row.number),
      [invAOver1.number, invAOver2.number, invAOver3.number],
    );
    assert.deepEqual(
      overdue.data.rows.map((row) => row.customerName),
      [`Alice Buyer ${stamp}`, `Bob Buyer ${stamp}`, `Acme Overdue ${stamp}`],
      "contact name wins, then company name",
    );
    assert.deepEqual(
      overdue.data.rows.map((row) => row.owedCents),
      [100000, 150000, 300000],
      "the part payment lowers the second invoice balance",
    );
    assert.deepEqual(
      overdue.data.rows.map((row) => row.daysLate),
      [19, 15, 10],
    );
    assert.equal(overdue.data.rows.some((row) => row.id === invAOver4.id), false);
    assert.equal(overdue.data.rows.some((row) => row.id === invAFuture.id), false);
    assert.equal(overdue.data.rows.some((row) => row.id === invADraftOver.id), false);
    assert.equal(overdue.data.rows.some((row) => row.id === invAVoidOver.id), false);
    assert.equal(overdue.data.rows.some((row) => row.id === invAPaidOver.id), false);
    assert.equal(overdue.data.rows.some((row) => row.id === invASettledSent.id), false);

    const html = renderToStaticMarkup(
      createElement(StillOwingCard, { overdue: overdue.data, currency: "USD" }),
    );
    assert.match(html, /\$6,000 unpaid on 4 overdue invoices\./);
    assert.match(html, new RegExp(`href="/invoices/${invAOver1.id}"`));
    assert.match(html, new RegExp(`href="/invoices/${invAOver2.id}"`));
    assert.match(html, new RegExp(`href="/invoices/${invAOver3.id}"`));
    assert.doesNotMatch(html, new RegExp(invAOver4.number));
  });

  test("Still owing shows one invoice in one business and calm empty copy in another", async () => {
    const one = await readPaymentsOverdue(clientB, tenantB, TODAY);
    assert.equal(one.ok, true, one.ok ? "" : JSON.stringify(one.error));
    if (!one.ok) return;
    assert.equal(one.data.count, 1, "the not-due sent invoice and draft are not overdue");
    assert.equal(one.data.totalCents, 200000);
    assert.equal(one.data.rows.length, 1);
    assert.equal(one.data.rows[0].number, `QA-${stamp}-BOVER`);
    assert.equal(one.data.rows[0].customerName, `Cara Buyer ${stamp}`);
    assert.equal(one.data.rows[0].daysLate, 12);
    assert.equal(one.data.rows[0].owedCents, 200000);

    const oneHtml = renderToStaticMarkup(
      createElement(StillOwingCard, { overdue: one.data, currency: "USD" }),
    );
    assert.match(oneHtml, /\$2,000 unpaid on 1 overdue invoice\./);
    assert.match(oneHtml, /href="\/invoices\//);
    assert.match(oneHtml, /Cara Buyer/);
    assert.match(oneHtml, /Due Dec 8, 2026/);
    assert.match(oneHtml, /12 days late/);
    assert.doesNotMatch(oneHtml, new RegExp(invBNotDue.number));

    const none = await readPaymentsOverdue(clientC, tenantC, TODAY);
    assert.equal(none.ok, true, none.ok ? "" : JSON.stringify(none.error));
    if (!none.ok) return;
    assert.equal(none.data.count, 0);
    assert.equal(none.data.totalCents, 0);
    assert.deepEqual(none.data.rows, []);

    const noneHtml = renderToStaticMarkup(
      createElement(StillOwingCard, { overdue: none.data, currency: "USD" }),
    );
    assert.match(noneHtml, new RegExp(INVOICE_LIST_EMPTY.overdue.replace(".", "\\.")));
    assert.doesNotMatch(noneHtml, /href="\/invoices\//);
    assert.doesNotMatch(noneHtml, /\$0/);
    assert.doesNotMatch(noneHtml, new RegExp(invCNoneOne.number));
    assert.doesNotMatch(noneHtml, new RegExp(invCNoneTwo.number));
    assert.doesNotMatch(noneHtml, /Could not load/);
  });

  test("month and method filters narrow the list through the same database reader", async () => {
    const december = paymentMonthBounds("2026-12");
    const november = paymentMonthBounds("2026-11");

    const dec = await listPayments(clientA, tenantA, { from: december.from, to: december.to });
    assert.equal(dec.ok, true, dec.ok ? "" : JSON.stringify(dec.error));
    if (dec.ok) {
      assert.equal(dec.data.total, 2, "this month has two payments; draft and void stay out");
      assert.equal(dec.data.totalCents, 100000);
      assert.deepEqual(
        dec.data.rows.map((row) => row.paidOn),
        ["2026-12-15", "2026-12-10"],
      );
    }

    const decCash = await listPayments(clientA, tenantA, {
      from: december.from,
      to: december.to,
      method: "cash",
    });
    assert.equal(decCash.ok, true);
    if (decCash.ok) {
      assert.equal(decCash.data.total, 1);
      assert.equal(decCash.data.totalCents, 50000);
      assert.equal(decCash.data.rows[0].method, "cash");
    }

    const decTransfer = await listPayments(clientA, tenantA, {
      from: december.from,
      to: december.to,
      method: "bank_transfer",
    });
    assert.equal(decTransfer.ok, true);
    if (decTransfer.ok) {
      assert.equal(decTransfer.data.total, 1);
      assert.equal(decTransfer.data.totalCents, 50000);
      assert.equal(decTransfer.data.rows[0].paidOn, "2026-12-15");
    }

    const nov = await listPayments(clientA, tenantA, { from: november.from, to: november.to });
    assert.equal(nov.ok, true);
    if (nov.ok) {
      assert.equal(nov.data.total, 2);
      assert.equal(nov.data.totalCents, 140000);
      assert.equal(nov.data.rows.every((row) => row.paidOn.startsWith("2026-11")), true);
    }

    const novCash = await listPayments(clientA, tenantA, {
      from: november.from,
      to: november.to,
      method: "cash",
    });
    assert.equal(novCash.ok, true);
    if (novCash.ok) assert.equal(novCash.data.total, 0);
  });

  test("another business sees only its own strip, overdue invoices and payment rows", async () => {
    const stripA = await readPaymentsStrip(clientA, tenantA, {
      currency: "USD",
      thisFrom: "2026-12-01",
      thisTo: "2026-12-31",
      lastFrom: "2026-11-01",
      lastTo: "2026-11-30",
    });
    const stripB = await readPaymentsStrip(clientB, tenantB, {
      currency: "USD",
      thisFrom: "2026-12-01",
      thisTo: "2026-12-31",
      lastFrom: "2026-11-01",
      lastTo: "2026-11-30",
    });
    assert.equal(stripA.ok, true);
    assert.equal(stripB.ok, true);
    if (stripA.ok) assert.equal(stripA.data.thisMonthCents, 100000);
    if (stripB.ok) {
      assert.equal(stripB.data.thisMonthCents, 30000, "the other business's payment is not counted");
      assert.equal(stripB.data.lastMonthCents, 0);
      assert.equal(stripB.data.count, 1);
    }

    const overdueA = await readPaymentsOverdue(clientA, tenantA, TODAY);
    const overdueB = await readPaymentsOverdue(clientB, tenantB, TODAY);
    assert.equal(overdueA.ok, true);
    assert.equal(overdueB.ok, true);
    if (overdueA.ok && overdueB.ok) {
      assert.equal(overdueA.data.rows.some((row) => row.number.includes("BOVER")), false);
      assert.equal(overdueB.data.rows.some((row) => row.number.includes("O1")), false);
      assert.equal(overdueA.data.rows.some((row) => row.id === invCNoneOne.id), false);
    }

    const listB = await listPayments(clientB, tenantB, {
      from: "2026-12-01",
      to: "2026-12-31",
    });
    assert.equal(listB.ok, true);
    if (listB.ok) {
      assert.equal(listB.data.total, 1);
      assert.equal(listB.data.totalCents, 30000);
      assert.equal(listB.data.rows.some((row) => row.invoiceNumber.includes("QA-" + stamp + "-O")), false);
    }

    const listC = await listPayments(clientC, tenantC, {
      from: "2026-12-01",
      to: "2026-12-31",
    });
    assert.equal(listC.ok, true);
    if (listC.ok) {
      assert.equal(listC.data.total, 0);
      assert.deepEqual(listC.data.rows, []);
    }

    const crossed = await listPayments(clientB, tenantB, { invoiceId: invAOver1.id });
    assert.equal(crossed.ok, true);
    if (crossed.ok) assert.equal(crossed.data.total, 0);
  });
}
