import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The Payments page: URL filters, summary words, loading, list loading and
 * tenant scope, CSV output, the invoice filter link, sidebar permission rule
 * and help article neighbours. The database checks run when the Supabase
 * environment is set.
 */

mock.module("server-only", () => ({}));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

const {
  PAYMENT_LIST_EMPTY,
  parsePaymentDate,
  parsePaymentMethod,
  parsePaymentSearch,
  paymentListHref,
  paymentSummaryWords,
} = await import("@/lib/payment-list");
const { ARTICLES, articleNeighbours } = await import("@/lib/guides-content");
const ClientLoading = (await import("@/app/(client)/loading")).default;

test("payment filters parse and stay in the address", () => {
  assert.equal(parsePaymentSearch("  INV-0002  "), "INV-0002");
  assert.equal(parsePaymentSearch(undefined), "");
  assert.equal(parsePaymentDate("2026-12-20"), "2026-12-20");
  assert.equal(parsePaymentDate("2026-02-30"), "");
  assert.equal(parsePaymentDate("today"), "");
  assert.equal(parsePaymentMethod("Bank Transfer"), "bank_transfer");
  assert.equal(parsePaymentMethod("cash"), "cash");
  assert.equal(parsePaymentMethod("crypto"), "");

  assert.equal(paymentListHref({}), "/payments");
  assert.equal(
    paymentListHref({
      query: " Ana ",
      from: "2026-12-01",
      to: "2026-12-20",
      method: "bank_transfer",
      invoiceId: "invoice-1",
      page: 2,
    }),
    "/payments?q=Ana&from=2026-12-01&to=2026-12-20&method=bank_transfer&invoice=invoice-1&page=2",
  );
  assert.equal(paymentListHref({ method: "crypto", from: "bad" }), "/payments");
});

test("the summary line names the count and total, and empty copy is plain", () => {
  assert.equal(paymentSummaryWords(1, 50000, "USD"), "1 payment, $500 total.");
  assert.equal(paymentSummaryWords(3, 125000, "USD"), "3 payments, $1,250 total.");
  assert.equal(paymentSummaryWords(0, 0, "USD"), "0 payments, $0 total.");
  assert.equal(PAYMENT_LIST_EMPTY.none, "No payments recorded yet.");
  assert.equal(PAYMENT_LIST_EMPTY.range, "No payments in this date range.");
  assert.equal(PAYMENT_LIST_EMPTY.filtered, "No payments match these filters.");
  assert.equal(PAYMENT_LIST_EMPTY.invoice, "No payments recorded on this invoice yet.");
});

test("the client loading state shows a busy skeleton", () => {
  const html = renderToStaticMarkup(createElement(ClientLoading));
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /aria-label="Loading"/);
});

test("the Payments page uses the shared list parts, filters, export and 44 px targets", () => {
  const page = readFileSync("app/(client)/payments/page.tsx", "utf8");
  const filters = readFileSync("components/client/payments/PaymentsFilters.tsx", "utf8");
  const modules = readFileSync("lib/modules.ts", "utf8");
  const invoicePayments = readFileSync("components/client/invoices/InvoicePayments.tsx", "utf8");
  const exportRoute = readFileSync("app/(client)/export/route.ts", "utf8");
  const listExport = readFileSync("lib/db/list-export.ts", "utf8");
  const db = readFileSync("lib/db/customer-payments.ts", "utf8");

  assert.match(page, /export default async function PaymentsPage/);
  assert.match(page, /await requireFeatureEnabled\(tenant\.id, "core_crm", "quotes"\)/);
  assert.match(page, /listPayments\(supabase, tenant\.id/);
  assert.match(page, /<PaymentsFilters/);
  assert.match(page, /paymentSummaryWords\(/);
  assert.match(page, /listCountLine\(/);
  assert.match(page, /<DownloadCsvButton[\s\S]*?kind="payments"/);
  assert.match(page, /<DataTable/);
  assert.match(page, /<EmptyState/);
  assert.match(page, /<Pagination/);
  assert.match(page, /min-h-11/);
  for (const header of ["Date", "Amount", "Method", "Contact", "Company", "Invoice", "Recorded by"]) {
    assert.ok(page.includes(`header: "${header}"`), `missing column ${header}`);
  }
  assert.match(page, /PAYMENT_LIST_EMPTY\.range/);
  assert.match(page, /PAYMENT_LIST_EMPTY\.filtered/);
  assert.match(page, /PAYMENT_LIST_EMPTY\.invoice/);
  assert.match(page, /href={`\/invoices\/\$\{payment\.invoiceId\}`}/);

  assert.match(filters, /useFilterUrl/);
  assert.match(filters, /LiveSearchField/);
  assert.match(filters, /param="q"/);
  assert.match(filters, /label="Search payments"/);
  assert.match(filters, /placeholder="Contact, company, or invoice number"/);
  assert.match(filters, /label="How it arrived"/);
  assert.match(filters, /label=\{key === "from" \? "Paid from" : "Paid through"\}/);
  assert.match(filters, /Clear filters/);
  assert.match(filters, /min-h-11/);

  assert.match(invoicePayments, /\/payments\?invoice=\$\{invoiceId\}/);
  assert.match(invoicePayments, /View all payments/);
  assert.match(modules, /href: "\/payments", label: "Payments", icon: "payments", featureId: "quotes"/);
  assert.match(exportRoute, /payments: \{ moduleId: "core_crm", featureId: "quotes" \}/);
  assert.match(exportRoute, /invoice: value\("invoice"\)/);
  assert.match(listExport, /"payments"/);
  assert.match(listExport, /case "payments":/);
  assert.match(db, /list_payments_page/);
  assert.match(db, /p_tenant_id: tenantId/);
});

test("the Payments help article has right neighbours and working cross-links", () => {
  const article = ARTICLES.find(
    (entry) => entry.topic === "calendar-reviews" && entry.slug === "payments-page",
  );
  assert.ok(article, "payments help article is missing");
  const neighbours = articleNeighbours(article);
  assert.equal(neighbours.previous?.slug, "invoice-page");
  assert.equal(neighbours.previous?.topic, "calendar-reviews");
  assert.equal(neighbours.next, undefined, "payments article is last in its topic");
  assert.equal(neighbours.position, neighbours.total);
  assert.ok(article.routes.includes("/payments"));
  assert.ok(article.routes.includes("/invoices/[id]"));
  const linkers = ARTICLES.filter((entry) =>
    JSON.stringify(entry).includes("calendar-reviews/payments-page"),
  );
  assert.ok(linkers.length >= 2, "invoice help pages should link to the Payments article");
  const paths = new Set(ARTICLES.map((entry) => `${entry.topic}/${entry.slug}`));
  for (const entry of ARTICLES) {
    for (const path of entry.related) assert.ok(paths.has(path), `${entry.slug} has a dead link ${path}`);
  }
});

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP payments database test: Supabase environment is not set.");
} else {
  const { listPayments, listPaymentsForExport, readPaymentInvoiceNumber } = await import(
    "@/lib/db/customer-payments"
  );
  const { readListExport } = await import("@/lib/db/list-export");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const db = connectDatabase(databaseUrl);
  const stamp = Date.now();
  const NOW = new Date("2026-12-20T12:00:00.000Z");
  const tenantIds = [];
  const userIds = [];

  let tenantA;
  let tenantB;
  let ana;
  let ben;
  let acme;
  let harbor;
  let invA1;
  let invA2;
  let invB1;
  let userA;
  let userB;

  async function makeTenant(label, suffix) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Payments QA ${label} ${stamp}`,
        slug: `payments-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        phone_number: `+1788${String(stamp).slice(-5)}${suffix}`,
        timezone: "UTC",
        currency_code: "USD",
        a2p_status: "not_required",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenantIds.push(data.id);
    return data.id;
  }

  async function makeUser(tenantId, label) {
    const email = `payments-${label}-${stamp}@example.com`;
    const created = await service.auth.admin.createUser({
      email,
      password: `Payments-${stamp}`,
      email_confirm: true,
    });
    assert.equal(created.error, null, String(created.error));
    userIds.push(created.data.user.id);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({
        tenant_id: tenantId,
        active_tenant_id: tenantId,
        full_name: label === "a" ? "Ana Owner" : "Ben Owner",
      })
      .eq("id", created.data.user.id);
    assert.equal(profile.error, null, String(profile.error));
    return created.data.user.id;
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

  async function makePerson(tenantId, name, phone, companyId) {
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name,
        phone,
        company_id: companyId,
        source: "manual",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeInvoice(tenantId, contactId, companyId, suffix) {
    const { data, error } = await service
      .from("customer_invoices")
      .insert({
        tenant_id: tenantId,
        contact_id: contactId,
        company_id: companyId,
        number: `INV-PAY-${stamp}-${suffix}`,
        issue_date: "2026-12-01",
        due_date: "2026-12-15",
        total_cents: 100000,
        currency: "USD",
        state: "sent",
        sent_at: "2026-12-01T10:00:00.000Z",
      })
      .select("id, number")
      .single();
    assert.equal(error, null, String(error));
    return data;
  }

  async function makePayment(tenantId, invoiceId, amountCents, paidOn, method, recordedBy = null, createdAt) {
    const { data, error } = await service
      .from("customer_invoice_payments")
      .insert({
        tenant_id: tenantId,
        invoice_id: invoiceId,
        amount_cents: amountCents,
        paid_on: paidOn,
        method,
        recorded_by: recordedBy,
        created_at: createdAt ?? `${paidOn}T12:00:00.000Z`,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  beforeAll(async () => {
    await db.unsafe(readFileSync("supabase/migrations/20261220010000_payments_page.sql", "utf8"));
    await db.unsafe("notify pgrst, 'reload schema'");

    tenantA = await makeTenant("a", "1");
    tenantB = await makeTenant("b", "2");
    userA = await makeUser(tenantA, "a");
    userB = await makeUser(tenantB, "b");
    acme = await makeCompany(tenantA, `Acme Pay ${stamp}`);
    harbor = await makeCompany(tenantA, `Harbor Pay ${stamp}`);
    ana = await makePerson(tenantA, `Ana Pay ${stamp}`, `+1777${String(stamp).slice(-5)}1`, acme);
    ben = await makePerson(tenantA, `Ben Pay ${stamp}`, `+1777${String(stamp).slice(-5)}2`, harbor);
    const other = await makePerson(
      tenantB,
      `Other Pay ${stamp}`,
      `+1777${String(stamp).slice(-5)}3`,
      null,
    );
    invA1 = await makeInvoice(tenantA, ana, acme, "A1");
    invA2 = await makeInvoice(tenantA, ben, harbor, "A2");
    invB1 = await makeInvoice(tenantB, other, null, "B1");

    await makePayment(tenantA, invA1.id, 50000, "2026-12-10", "bank_transfer", userA, "2026-12-10T09:00:00.000Z");
    await makePayment(tenantA, invA1.id, 25000, "2026-12-15", "cash", userA, "2026-12-15T09:00:00.000Z");
    await makePayment(tenantA, invA2.id, 10000, "2026-12-18", "card", null, "2026-12-18T09:00:00.000Z");
    await makePayment(tenantB, invB1.id, 9000, "2026-12-12", "other", userB, "2026-12-12T09:00:00.000Z");
  });

  afterAll(async () => {
    for (const tenantId of tenantIds.filter(Boolean)) {
      await db`delete from public.audit_log where tenant_id = ${tenantId}`;
      await service.from("tenants").delete().eq("id", tenantId);
    }
    for (const userId of userIds.filter(Boolean)) {
      await service.auth.admin.deleteUser(userId);
    }
    await db.close();
  });

  test("payments load newest first with invoice, contact, company, method and recorder", async () => {
    const result = await listPayments(service, tenantA);
    assert.equal(result.ok, true, JSON.stringify(result));
    if (!result.ok) return;
    assert.equal(result.data.page, 1);
    assert.equal(result.data.total, 3);
    assert.equal(result.data.totalCents, 85000);
    assert.deepEqual(
      result.data.rows.map((row) => row.paidOn),
      ["2026-12-18", "2026-12-15", "2026-12-10"],
    );
    const cash = result.data.rows[1];
    assert.equal(cash.invoiceId, invA1.id);
    assert.equal(cash.invoiceNumber, invA1.number);
    assert.equal(cash.amountCents, 25000);
    assert.equal(cash.method, "cash");
    assert.equal(cash.methodWords, "Cash");
    assert.equal(cash.contactName, `Ana Pay ${stamp}`);
    assert.equal(cash.companyName, `Acme Pay ${stamp}`);
    assert.equal(cash.recordedByName, "Ana Owner");
    assert.equal(result.data.rows[0].recordedByName, null);
  });

  test("date range, method, search and invoice filters narrow rows and the summary", async () => {
    const range = await listPayments(service, tenantA, { from: "2026-12-10", to: "2026-12-15" });
    assert.equal(range.ok, true);
    if (range.ok) {
      assert.equal(range.data.total, 2);
      assert.equal(range.data.totalCents, 75000);
      assert.deepEqual(range.data.rows.map((row) => row.amountCents), [25000, 50000]);
    }

    const cash = await listPayments(service, tenantA, { method: "cash" });
    assert.equal(cash.ok, true);
    if (cash.ok) {
      assert.equal(cash.data.total, 1);
      assert.equal(cash.data.totalCents, 25000);
      assert.equal(cash.data.rows[0].method, "cash");
    }

    const byContact = await listPayments(service, tenantA, { query: "Ana" });
    assert.equal(byContact.ok, true);
    if (byContact.ok) assert.equal(byContact.data.total, 2);

    const byCompany = await listPayments(service, tenantA, { query: "Harbor" });
    assert.equal(byCompany.ok, true);
    if (byCompany.ok) {
      assert.equal(byCompany.data.total, 1);
      assert.equal(byCompany.data.rows[0].invoiceId, invA2.id);
    }

    const byNumber = await listPayments(service, tenantA, { query: `-${stamp}-A2` });
    assert.equal(byNumber.ok, true);
    if (byNumber.ok) {
      assert.equal(byNumber.data.total, 1);
      assert.equal(byNumber.data.rows[0].amountCents, 10000);
    }

    const none = await listPayments(service, tenantA, { query: "nothing matches this" });
    assert.equal(none.ok, true);
    if (none.ok) {
      assert.equal(none.data.total, 0);
      assert.equal(none.data.totalCents, 0);
      assert.deepEqual(none.data.rows, []);
    }

    const invoice = await listPayments(service, tenantA, { invoiceId: invA1.id });
    assert.equal(invoice.ok, true);
    if (invoice.ok) {
      assert.equal(invoice.data.total, 2);
      assert.equal(invoice.data.totalCents, 75000);
      assert.equal(invoice.data.rows.every((row) => row.invoiceId === invA1.id), true);
    }

    const secondPage = await listPayments(service, tenantA, { page: 2 });
    assert.equal(secondPage.ok, true);
    if (secondPage.ok) {
      assert.deepEqual(secondPage.data.rows, []);
      assert.equal(secondPage.data.total, 3);
      assert.equal(secondPage.data.totalCents, 85000);
    }
  });

  test("another business sees no payments and cannot filter by this business's invoice", async () => {
    const ownB = await listPayments(service, tenantB);
    assert.equal(ownB.ok, true);
    if (ownB.ok) {
      assert.equal(ownB.data.total, 1);
      assert.equal(ownB.data.totalCents, 9000);
      assert.equal(ownB.data.rows[0].invoiceId, invB1.id);
      assert.equal(ownB.data.rows[0].recordedByName, "Ben Owner");
    }

    const crossed = await listPayments(service, tenantB, { invoiceId: invA1.id });
    assert.equal(crossed.ok, true);
    if (crossed.ok) {
      assert.equal(crossed.data.total, 0);
      assert.deepEqual(crossed.data.rows, []);
    }

    const crossedOther = await listPayments(service, tenantA, { invoiceId: invB1.id });
    assert.equal(crossedOther.ok, true);
    if (crossedOther.ok) {
      assert.equal(crossedOther.data.total, 0);
      assert.deepEqual(crossedOther.data.rows, []);
    }

    const unknown = await listPayments(service, tenantA, { invoiceId: randomUUID() });
    assert.equal(unknown.ok, true);
    if (unknown.ok) assert.equal(unknown.data.total, 0);

    const numberOwn = await readPaymentInvoiceNumber(service, tenantA, invA1.id);
    assert.equal(numberOwn.ok, true);
    if (numberOwn.ok) assert.equal(numberOwn.data, invA1.number);
    const numberCrossed = await readPaymentInvoiceNumber(service, tenantB, invA1.id);
    assert.equal(numberCrossed.ok, true);
    if (numberCrossed.ok) assert.equal(numberCrossed.data, null);
    const numberUnknown = await readPaymentInvoiceNumber(service, tenantA, randomUUID());
    assert.equal(numberUnknown.ok, true);
    if (numberUnknown.ok) assert.equal(numberUnknown.data, null);
  });

  test("CSV export uses the same filtered rows and keeps the tenant scope", async () => {
    const tenantAO = { id: tenantA, timezone: "UTC", currency_code: "USD" };
    const tenantBO = { id: tenantB, timezone: "UTC", currency_code: "USD" };

    const all = await readListExport(service, tenantAO, { kind: "payments" }, { now: NOW });
    assert.equal(all.ok, true, JSON.stringify(all));
    if (!all.ok) return;
    assert.equal(all.data.filename, "payments-2026-12-20.csv");
    assert.equal(all.data.rowCount, 3);
    assert.ok(
      all.data.csv.includes(
        "Date,Amount,Method,Contact,Company,Invoice number,Recorded by",
      ),
    );
    assert.ok(
      all.data.csv.includes(
        `2026-12-10,500.00,Bank transfer,Ana Pay ${stamp},Acme Pay ${stamp},${invA1.number},Ana Owner`,
      ),
    );
    assert.ok(all.data.csv.includes("2026-12-18,100.00,Card,Ben Pay"));
    assert.equal(all.data.csv.includes(invB1.number), false);
    assert.equal(all.data.csv.includes(`Other Pay ${stamp}`), false);

    const filtered = await readListExport(
      service,
      tenantAO,
      { kind: "payments", method: "cash", from: "2026-12-10", to: "2026-12-15" },
      { now: NOW },
    );
    assert.equal(filtered.ok, true);
    if (filtered.ok) {
      assert.equal(filtered.data.rowCount, 1);
      assert.ok(filtered.data.csv.includes("2026-12-15,250.00,Cash"));
      assert.equal(filtered.data.csv.includes("500.00"), false);
    }

    const byInvoice = await readListExport(
      service,
      tenantAO,
      { kind: "payments", invoice: invA2.id },
      { now: NOW },
    );
    assert.equal(byInvoice.ok, true);
    if (byInvoice.ok) {
      assert.equal(byInvoice.data.rowCount, 1);
      assert.ok(byInvoice.data.csv.includes(invA2.number));
    }

    const tenantBExport = await readListExport(service, tenantBO, { kind: "payments" }, { now: NOW });
    assert.equal(tenantBExport.ok, true);
    if (tenantBExport.ok) {
      assert.equal(tenantBExport.data.rowCount, 1);
      assert.ok(tenantBExport.data.csv.includes(invB1.number));
      assert.equal(tenantBExport.data.csv.includes(invA1.number), false);
    }

    const crossed = await readListExport(
      service,
      tenantBO,
      { kind: "payments", invoice: invA1.id },
      { now: NOW },
    );
    assert.equal(crossed.ok, true);
    if (crossed.ok) assert.equal(crossed.data.rowCount, 0);

    const exported = await listPaymentsForExport(service, tenantA, { method: "card" });
    assert.equal(exported.ok, true);
    if (exported.ok) {
      assert.equal(exported.data.length, 1);
      assert.equal(exported.data[0].methodWords, "Card");
    }
  });
}
