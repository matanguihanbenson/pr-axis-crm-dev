import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

function pdfText(bytes) {
  const dir = mkdtempSync(path.join(tmpdir(), "customer-invoice-pdf-"));
  const file = path.join(dir, "invoice.pdf");
  try {
    writeFileSync(file, bytes);
    const result = spawnSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8" });
    assert.equal(result.error, undefined, "pdftotext is needed to read the generated PDF");
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Customer invoices. An accepted quote makes a draft invoice with copied
 * lines, the quote stays as it was, numbers never repeat, another business
 * sees nothing, sent invoices cannot be deleted, paid invoices cannot go
 * back, and the summary counts only open invoices.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP customer-invoices test: Supabase environment is not set.");
} else {
  const { createQuote, getQuote, markQuote } = await import("@/lib/db/quotes");
  const {
    createInvoiceFromQuote,
    getCustomerInvoice,
    getCustomerInvoiceSummary,
    listCustomerInvoices,
    recordCustomerInvoicePayment,
    removeCustomerInvoicePayment,
    setCustomerInvoiceState,
  } = await import("@/lib/db/customer-invoices");
  const {
    INVOICE_PAYMENT,
    INVOICE_PUBLIC,
    invoiceBalanceWords,
    invoiceSummaryWords,
    parseInvoicePaymentAmount,
  } = await import("@/lib/invoice-words");
  const { getCustomerInvoiceByToken, getCustomerInvoiceForSend } = await import(
    "@/lib/db/customer-invoice-links"
  );
  const { invoiceSheet } = await import("@/lib/invoice-sheet");
  const { buildInvoicePdfForBusiness, invoicePdfFilename } = await import("@/lib/invoice-pdf");
  const { createTestProvider } = await import("@/lib/mail/providers/test");
  const { sendInvoiceToCustomer } = await import("@/app/(client)/invoices/send");
  const { InvoiceSheetView } = await import("@/components/invoice/InvoiceSheetView");
  const { connectDatabase, databaseUrlFromEnv } = await import("./support/database.mjs");
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const MAIL_SETTINGS = [
    "mail_minute_limit",
    "mail_tenant_day_limit",
    "mail_plan_day_crm_system",
    "mail_plan_day_full_automate",
    "mail_global_day_limit",
    "mail_cost_micros",
    "mail_warn_percent",
    "mail_global_paused",
  ];
  const mailDefaults = {
    mail_minute_limit: "10",
    mail_tenant_day_limit: "100",
    mail_plan_day_crm_system: "50",
    mail_plan_day_full_automate: "500",
    mail_global_day_limit: "1000",
    mail_cost_micros: "250",
    mail_warn_percent: "80",
    mail_global_paused: "false",
  };
  const savedSettings = new Map();

  const stamp = Date.now();
  const TODAY = "2026-12-15";
  const NOW = new Date("2026-12-15T04:00:00Z");
  const tenants = [];
  const users = [];
  let tenantA;
  let tenantB;
  let tenantC;
  let clientA;
  let clientB;
  let clientC;
  let clientAMember;
  let personA;
  let personB;
  let companyA;
  let quoteA;
  let invoiceA;
  let invoiceA2;
  let personAEmail;

  async function makeTenant(label, currency = "USD") {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Invoices QA ${label} ${stamp}`,
        slug: `invoices-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "Asia/Manila",
        currency_code: currency,
      })
      .select("id, business_name, currency_code")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data;
  }

  async function makeUser(tenantId, label, role = "client_admin") {
    const email = `invoices-${label}-${stamp}@example.com`;
    const password = `Invoices-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: created.data.user.id, role });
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

  async function makePerson(tenantId, name, phone, companyId = null, email) {
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name,
        phone,
        email: email ?? `${name.split(" ")[0].toLowerCase()}-${stamp}@example.com`,
        source: "manual",
        ...(companyId ? { company_id: companyId } : {}),
      })
      .select("id, email")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeAcceptedQuote(client, tenantId, contactId, lines, title, note = null) {
    const made = await createQuote(client, tenantId, {
      title,
      contactId,
      serviceId: null,
      validUntil: "2027-01-31",
      note,
      lines,
    });
    assert.equal(made.ok, true, JSON.stringify(made));
    if (!made.ok) throw new Error("quote was not made");
    assert.equal(made.data.saved, true, JSON.stringify(made));
    const accepted = await markQuote(client, tenantId, made.data.id, "accepted");
    assert.equal(accepted.ok, true, JSON.stringify(accepted));
    if (!accepted.ok) throw new Error("quote was not accepted");
    assert.equal(accepted.data, true);
    return made.data.id;
  }

  // A quote makes one invoice, so any test that needs another invoice makes a
  // fresh accepted quote for the same customer.
  async function makeExtraInvoice(label, note = null, issueDate = TODAY) {
    const quoteId = await makeAcceptedQuote(
      clientA,
      tenantA.id,
      personA,
      [{ description: `Extra line ${label} ${stamp}`, quantity: 1, unitPriceCents: 20000 }],
      `Extra quote ${label} ${stamp}`,
      note,
    );
    return createInvoiceFromQuote(clientA, tenantA.id, quoteId, issueDate);
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    tenantC = await makeTenant("c", "CAD");
    clientA = await makeUser(tenantA.id, "a");
    clientB = await makeUser(tenantB.id, "b");
    clientC = await makeUser(tenantC.id, "c");
    clientAMember = await makeUser(tenantA.id, "a-member", "client_user");
    companyA = await makeCompany(tenantA.id, `Buyer Co ${stamp}`);
    personAEmail = `quinn-${stamp}@example.com`;
    personA = await makePerson(
      tenantA.id,
      "Quinn Buyer",
      `+1679${String(stamp).slice(-6)}`,
      companyA,
      personAEmail,
    );
    personB = await makePerson(tenantB.id, "Other Buyer", `+1679${String(stamp).slice(-5)}3`);

    const { data: settings } = await service
      .from("system_settings")
      .select("key, value")
      .in("key", MAIL_SETTINGS);
    for (const row of settings ?? []) savedSettings.set(row.key, row.value);
    for (const [key, value] of Object.entries(mailDefaults)) {
      await service.from("system_settings").upsert({ key, value }, { onConflict: "key" });
    }
    quoteA = await makeAcceptedQuote(
      clientA,
      tenantA.id,
      personA,
      [
        { description: `Brake pads ${stamp}`, quantity: 2, unitPriceCents: 2500 },
        { description: "Labour", quantity: 1.5, unitPriceCents: 10000 },
      ],
      "Brakes and discs",
      "Parts arrive on Monday.",
    );
  });

  afterAll(async () => {
    if (clientA) await clientA.auth.signOut();
    if (clientB) await clientB.auth.signOut();
    if (clientC) await clientC.auth.signOut();
    if (clientAMember) await clientAMember.auth.signOut();
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
    for (const [key, value] of savedSettings) {
      if (value === null) await service.from("system_settings").delete().eq("key", key);
      else await service.from("system_settings").upsert({ key, value }, { onConflict: "key" });
    }
  });

  async function assertInvoiceLocked(invoiceId, label) {
    const { data: before, error: beforeError } = await service
      .from("customer_invoices")
      .select("id, number, note, due_date, total_cents, state")
      .eq("id", invoiceId)
      .single();
    assert.equal(beforeError, null, String(beforeError));
    const { data: linesBefore, error: linesError } = await service
      .from("customer_invoice_lines")
      .select("id, description, amount_cents")
      .eq("invoice_id", invoiceId)
      .order("position", { ascending: true });
    assert.equal(linesError, null, String(linesError));
    assert.ok(linesBefore.length > 0, "the invoice has lines");

    for (const [column, value] of [
      ["note", "Changed after leaving draft"],
      ["number", `${before.number}-X`],
      ["due_date", "2027-06-01"],
      ["issue_date", "2026-01-01"],
      ["total_cents", 1],
      ["currency", "EUR"],
      ["contact_id", null],
      ["quote_id", null],
      ["token", "b".repeat(48)],
    ]) {
      const changed = await service
        .from("customer_invoices")
        .update({ [column]: value })
        .eq("id", invoiceId);
      assert.notEqual(changed.error, null, `a ${label} invoice cannot change ${column}`);
    }

    const added = await service.from("customer_invoice_lines").insert({
      tenant_id: tenantA.id,
      invoice_id: invoiceId,
      description: "Added after leaving draft",
      quantity: 1,
      unit_price_cents: 100,
      amount_cents: 100,
      position: 9,
    });
    assert.notEqual(added.error, null, `a line cannot be added to a ${label} invoice`);

    const changedLine = await service
      .from("customer_invoice_lines")
      .update({ description: "Changed after leaving draft" })
      .eq("id", linesBefore[0].id);
    assert.notEqual(changedLine.error, null, `a line cannot change on a ${label} invoice`);

    const removedLine = await service
      .from("customer_invoice_lines")
      .delete()
      .eq("id", linesBefore[0].id);
    assert.notEqual(removedLine.error, null, `a line cannot be removed from a ${label} invoice`);

    const { data: after } = await service
      .from("customer_invoices")
      .select("number, note, due_date, total_cents, state")
      .eq("id", invoiceId)
      .single();
    assert.deepEqual(after, {
      number: before.number,
      note: before.note,
      due_date: before.due_date,
      total_cents: before.total_cents,
      state: before.state,
    });
    const { data: linesAfter } = await service
      .from("customer_invoice_lines")
      .select("id, description, amount_cents")
      .eq("invoice_id", invoiceId)
      .order("position", { ascending: true });
    assert.deepEqual(linesAfter, linesBefore, "no line was added, changed or removed");
  }

  test("invoice policies are select-only for signed-in clients", async () => {
    const databaseUrl = databaseUrlFromEnv();
    if (!databaseUrl) return;
    const db = connectDatabase(databaseUrl);
    const policies = await db`
      select tablename, cmd
      from pg_policies
      where schemaname = 'public'
        and tablename in ('customer_invoices', 'customer_invoice_lines', 'customer_invoice_counters')
      order by tablename
    `;
    assert.equal(policies.length, 3, "each invoice table has one authenticated policy");
    assert.equal(
      policies.every((policy) => policy.cmd === "SELECT"),
      true,
      "authenticated policies are select-only",
    );
    const writeGrants = await db`
      select table_name, privilege_type
      from information_schema.role_table_grants
      where table_schema = 'public'
        and table_name in ('customer_invoices', 'customer_invoice_lines', 'customer_invoice_counters')
        and grantee in ('authenticated', 'anon')
        and privilege_type <> 'SELECT'
    `;
    assert.equal(writeGrants.length, 0, "signed-in and anonymous clients get no direct write grant");
    await db.close();
  });

  test("an invoice made from a quote copies its lines and total and leaves the quote alone", async () => {
    const quoteBefore = await getQuote(clientA, tenantA.id, quoteA, TODAY);
    assert.equal(quoteBefore.ok, true, JSON.stringify(quoteBefore));
    if (!quoteBefore.ok || !quoteBefore.data) return;

    const made = await createInvoiceFromQuote(clientA, tenantA.id, quoteA, TODAY);
    assert.equal(made.ok, true, JSON.stringify(made));
    if (!made.ok) return;
    invoiceA = made.data;

    assert.equal(made.data.number, "INV-0001", "the first invoice in a business counts from one");
    const detail = await getCustomerInvoice(clientA, tenantA.id, made.data.id, TODAY);
    assert.equal(detail.ok, true, JSON.stringify(detail));
    if (!detail.ok || !detail.data) return;
    const invoice = detail.data;

    assert.equal(invoice.number, "INV-0001");
    assert.equal(invoice.state, "draft");
    assert.equal(invoice.stateWords, "Draft");
    assert.equal(invoice.issueDate, TODAY);
    assert.equal(invoice.dueDate, "2026-12-29", "the due day is 14 days after the issue day");
    assert.equal(invoice.currency, "USD", "the currency comes from the business");
    assert.equal(invoice.customerName, "Quinn Buyer");
    assert.equal(invoice.contactName, "Quinn Buyer");
    assert.equal(invoice.companyName, `Buyer Co ${stamp}`);
    assert.equal(invoice.quoteId, quoteA);
    assert.equal(invoice.totalCents, 20000);
    assert.equal(invoice.note, "Parts arrive on Monday.");
    assert.equal(invoice.lines.length, 2);
    assert.deepEqual(
      invoice.lines.map((line) => ({
        description: line.description,
        quantity: line.quantity,
        unitPriceCents: line.unitPriceCents,
        amountCents: line.amountCents,
      })),
      [
        { description: `Brake pads ${stamp}`, quantity: 2, unitPriceCents: 2500, amountCents: 5000 },
        { description: "Labour", quantity: 1.5, unitPriceCents: 10000, amountCents: 15000 },
      ],
    );

    const quoteAfter = await getQuote(clientA, tenantA.id, quoteA, TODAY);
    assert.equal(quoteAfter.ok, true, JSON.stringify(quoteAfter));
    if (!quoteAfter.ok || !quoteAfter.data) return;
    assert.equal(quoteAfter.data.status, "accepted");
    assert.equal(quoteAfter.data.statusWords, "Accepted");
    assert.equal(quoteAfter.data.totalCents, quoteBefore.data.totalCents);
    assert.equal(quoteAfter.data.lines.length, quoteBefore.data.lines.length);
    assert.equal(quoteAfter.data.answeredAt, quoteBefore.data.answeredAt);

    const again = await createInvoiceFromQuote(clientA, tenantA.id, quoteA, TODAY);
    assert.equal(again.ok, false, "a quote makes one invoice only");

    const repeated = await makeExtraInvoice("second");
    assert.equal(repeated.ok, true, JSON.stringify(repeated));
    if (!repeated.ok) return;
    invoiceA2 = repeated.data;
    assert.equal(repeated.data.number, "INV-0002");
    assert.notEqual(repeated.data.id, invoiceA.id);
    const repeatedDetail = await getCustomerInvoice(clientA, tenantA.id, repeated.data.id, TODAY);
    assert.equal(repeatedDetail.ok, true, JSON.stringify(repeatedDetail));
    if (repeatedDetail.ok && repeatedDetail.data) assert.equal(repeatedDetail.data.totalCents, 20000);
    const quoteStill = await getQuote(clientA, tenantA.id, quoteA, TODAY);
    assert.equal(quoteStill.ok && quoteStill.data?.status, "accepted");
  });

  test("invoice numbers never repeat and two invoices made together differ", async () => {
    const before = await service
      .from("customer_invoices")
      .select("number")
      .eq("tenant_id", tenantA.id)
      .order("created_at", { ascending: true });
    assert.equal(before.error, null, String(before.error));
    const existing = new Set((before.data ?? []).map((row) => row.number));
    assert.equal(existing.size, before.data.length, "numbers already stored are unique");

    const quoteOne = await makeAcceptedQuote(
      clientA,
      tenantA.id,
      personA,
      [{ description: `Number one ${stamp}`, quantity: 1, unitPriceCents: 10000 }],
      `Number one ${stamp}`,
    );
    const quoteTwo = await makeAcceptedQuote(
      clientA,
      tenantA.id,
      personA,
      [{ description: `Number two ${stamp}`, quantity: 1, unitPriceCents: 10000 }],
      `Number two ${stamp}`,
    );
    const [one, two] = await Promise.all([
      createInvoiceFromQuote(clientA, tenantA.id, quoteOne, TODAY),
      createInvoiceFromQuote(clientA, tenantA.id, quoteTwo, TODAY),
    ]);
    assert.equal(one.ok, true, JSON.stringify(one));
    assert.equal(two.ok, true, JSON.stringify(two));
    if (!one.ok || !two.ok) return;
    assert.notEqual(one.data.id, two.data.id);
    assert.notEqual(one.data.number, two.data.number, "two invoices made together get different numbers");
    for (const number of [one.data.number, two.data.number]) {
      assert.match(number, /^INV-\d{4,}$/);
      assert.equal(existing.has(number), false, "no number was reused");
    }

    const all = await service
      .from("customer_invoices")
      .select("number")
      .eq("tenant_id", tenantA.id);
    assert.equal(all.error, null, String(all.error));
    const numbers = (all.data ?? []).map((row) => row.number);
    assert.equal(new Set(numbers).size, numbers.length, "every stored number is distinct");

    // A draft may be removed, but its number is not handed out again.
    const draft = await makeExtraInvoice("removed draft");
    assert.equal(draft.ok, true, JSON.stringify(draft));
    if (!draft.ok) return;
    const removed = await service.from("customer_invoices").delete().eq("id", draft.data.id);
    assert.equal(removed.error, null, String(removed.error));
    const next = await makeExtraInvoice("after removal");
    assert.equal(next.ok, true, JSON.stringify(next));
    if (!next.ok) return;
    assert.notEqual(next.data.number, draft.data.number, "a removed draft number is not reused");
    assert.equal(numbers.includes(next.data.number), false);
  });

  test("an invoice keeps the quote's own note, and stays empty when the quote has none", async () => {
    const withNote = await makeExtraInvoice("note copy", "Website redesign, 3 pages, hosting first year");
    assert.equal(withNote.ok, true, JSON.stringify(withNote));
    if (!withNote.ok) return;
    const noted = await getCustomerInvoice(clientA, tenantA.id, withNote.data.id, TODAY);
    assert.equal(noted.ok, true, JSON.stringify(noted));
    if (noted.ok && noted.data) {
      assert.equal(noted.data.note, "Website redesign, 3 pages, hosting first year");
      assert.equal(noted.data.note?.startsWith("Q-"), false, "the quote number is not the note");
    }

    const withoutNote = await makeExtraInvoice("no note");
    assert.equal(withoutNote.ok, true, JSON.stringify(withoutNote));
    if (!withoutNote.ok) return;
    const plain = await getCustomerInvoice(clientA, tenantA.id, withoutNote.data.id, TODAY);
    assert.equal(plain.ok, true, JSON.stringify(plain));
    if (plain.ok && plain.data) assert.equal(plain.data.note, null);
  });

  test("another business never sees or changes this invoice", async () => {
    const direct = await clientB.from("customer_invoices").select("id").eq("id", invoiceA.id);
    assert.equal(direct.error, null, String(direct.error));
    assert.deepEqual(direct.data, [], "another business reads no invoice row");

    const lines = await clientB
      .from("customer_invoice_lines")
      .select("id")
      .eq("invoice_id", invoiceA.id);
    assert.equal(lines.error, null, String(lines.error));
    assert.deepEqual(lines.data, [], "another business reads no invoice line");

    const read = await getCustomerInvoice(clientB, tenantB.id, invoiceA.id, TODAY);
    assert.equal(read.ok, true, JSON.stringify(read));
    if (read.ok) assert.equal(read.data, null);

    const sendRead = await getCustomerInvoiceForSend(service, tenantB.id, invoiceA.id);
    assert.equal(sendRead.ok, true, JSON.stringify(sendRead));
    if (sendRead.ok) {
      assert.equal(sendRead.data, null, "another business cannot read this invoice for sending");
    }
    const { data: tenantBRow, error: tenantBError } = await service
      .from("tenants")
      .select("id, business_name, logo_url, theme, mode")
      .eq("id", tenantB.id)
      .single();
    assert.equal(tenantBError, null, String(tenantBError));
    const foreignPdf = await buildInvoicePdfForBusiness(service, tenantBRow, invoiceA.id, TODAY);
    assert.equal(foreignPdf.ok, true, JSON.stringify(foreignPdf));
    if (foreignPdf.ok) {
      assert.equal(foreignPdf.data, null, "another business cannot produce this invoice PDF");
    }
    const crossProvider = createTestProvider({ ok: true, providerMessageId: "should-not-send" });
    const crossSend = await sendInvoiceToCustomer(service, {
      tenant: {
        id: tenantB.id,
        business_name: tenantB.business_name,
        currency_code: "USD",
      },
      invoiceId: invoiceA.id,
      from: "other@example.com",
      now: NOW,
      provider: crossProvider,
    });
    assert.equal(crossSend.status, "failed", "another business cannot send this invoice");
    assert.equal(crossProvider.calls.length, 0, "no foreign mail or PDF leaves");

    const pdfRoute = readFileSync("app/(client)/invoices/[id]/pdf/route.ts", "utf8");
    assert.match(pdfRoute, /getClientSession/);
    assert.match(pdfRoute, /isClientRole/);
    assert.match(pdfRoute, /session\.data\.tenant/);
    assert.match(pdfRoute, /buildInvoicePdfForBusiness/);
    assert.doesNotMatch(pdfRoute, /getAdminSupabase/, "the PDF download is not a service-role bypass");

    const changed = await setCustomerInvoiceState(clientB, tenantB.id, invoiceA.id, "void");
    assert.equal(changed.ok, false);

    const wrongTenant = await clientB.rpc("create_invoice_from_quote", {
      p_tenant: tenantA.id,
      p_quote: quoteA,
      p_issue_date: TODAY,
      p_due_date: "2026-12-29",
    });
    assert.notEqual(wrongTenant.error, null, "another business cannot make an invoice in this business");
    assert.match(String(wrongTenant.error?.message ?? ""), /CRM_UNAUTHORIZED/);

    const { data: after } = await service
      .from("customer_invoices")
      .select("state")
      .eq("id", invoiceA.id)
      .single();
    assert.equal(after.state, "draft", "the invoice was not changed");
  });

  test("a sent invoice cannot be deleted and paid or void invoices cannot go back", async () => {
    const sent = await setCustomerInvoiceState(clientA, tenantA.id, invoiceA.id, "sent");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    if (sent.ok) assert.equal(sent.data, true);

    const sentDetail = await getCustomerInvoice(clientA, tenantA.id, invoiceA.id, TODAY);
    assert.equal(sentDetail.ok && sentDetail.data?.state, "sent");
    assert.ok(sentDetail.ok && sentDetail.data?.sentAt, "sent day is stored");
    await assertInvoiceLocked(invoiceA.id, "sent");

    const deleted = await service.from("customer_invoices").delete().eq("id", invoiceA.id);
    assert.notEqual(deleted.error, null, "a sent invoice cannot be deleted");
    assert.match(String(deleted.error?.message ?? ""), /sent invoice cannot be deleted/i);
    const stillThere = await service
      .from("customer_invoices")
      .select("id")
      .eq("id", invoiceA.id)
      .maybeSingle();
    assert.equal(stillThere.error, null, String(stillThere.error));
    assert.ok(stillThere.data, "the sent invoice is still stored");

    const backToDraft = await service
      .from("customer_invoices")
      .update({ state: "draft" })
      .eq("id", invoiceA.id);
    assert.notEqual(backToDraft.error, null, "a sent invoice cannot go back to draft");

    const paid = await setCustomerInvoiceState(clientA, tenantA.id, invoiceA.id, "paid");
    assert.equal(paid.ok, true, JSON.stringify(paid));
    const paidDetail = await getCustomerInvoice(clientA, tenantA.id, invoiceA.id, TODAY);
    assert.equal(paidDetail.ok && paidDetail.data?.state, "paid");
    assert.ok(paidDetail.ok && paidDetail.data?.paidAt, "paid day is stored");
    await assertInvoiceLocked(invoiceA.id, "paid");

    const paidToVoid = await setCustomerInvoiceState(clientA, tenantA.id, invoiceA.id, "void");
    assert.equal(paidToVoid.ok, false, "a paid invoice cannot be voided");
    const paidToDraft = await service
      .from("customer_invoices")
      .update({ state: "draft" })
      .eq("id", invoiceA.id);
    assert.notEqual(paidToDraft.error, null, "a paid invoice cannot go back to draft");

    const voided = await setCustomerInvoiceState(clientA, tenantA.id, invoiceA2.id, "void");
    assert.equal(voided.ok, true, JSON.stringify(voided));
    const voidDetail = await getCustomerInvoice(clientA, tenantA.id, invoiceA2.id, TODAY);
    assert.equal(voidDetail.ok && voidDetail.data?.state, "void");
    assert.ok(voidDetail.ok && voidDetail.data?.voidedAt, "void day is stored");
    await assertInvoiceLocked(invoiceA2.id, "void");

    const voidToPaid = await setCustomerInvoiceState(clientA, tenantA.id, invoiceA2.id, "paid");
    assert.equal(voidToPaid.ok, false, "a void invoice cannot be marked paid");
    const voidDelete = await service.from("customer_invoices").delete().eq("id", invoiceA2.id);
    assert.notEqual(voidDelete.error, null, "a void invoice is not deleted either");
    const voidToDraft = await service
      .from("customer_invoices")
      .update({ state: "draft" })
      .eq("id", invoiceA2.id);
    assert.notEqual(voidToDraft.error, null, "a void invoice cannot go back to draft");
  });

  test("the list summary adds only open rows and counts sent past-due ones", async () => {
    assert.equal(
      invoiceSummaryWords(4, 520000, 2, "USD"),
      "4 open, $5,200 unpaid. 2 sent past the due day.",
    );

    const quoteDraft = await makeAcceptedQuote(
      clientC,
      tenantC.id,
      null,
      [{ description: "Draft work", quantity: 1, unitPriceCents: 10000 }],
      "Draft invoice quote",
    );
    const quoteSent = await makeAcceptedQuote(
      clientC,
      tenantC.id,
      null,
      [{ description: "Sent work", quantity: 1, unitPriceCents: 20000 }],
      "Sent invoice quote",
    );
    const quotePaid = await makeAcceptedQuote(
      clientC,
      tenantC.id,
      null,
      [{ description: "Paid work", quantity: 1, unitPriceCents: 30000 }],
      "Paid invoice quote",
    );
    const quoteVoid = await makeAcceptedQuote(
      clientC,
      tenantC.id,
      null,
      [{ description: "Void work", quantity: 1, unitPriceCents: 40000 }],
      "Void invoice quote",
    );
    // A quote makes one invoice, so the past sent row and the old draft row use
    // two more quotes for the same customer.
    const quotePastSent = await makeAcceptedQuote(
      clientC,
      tenantC.id,
      null,
      [{ description: "Past sent work", quantity: 1, unitPriceCents: 20000 }],
      "Past sent invoice quote",
    );
    const quoteOldDraft = await makeAcceptedQuote(
      clientC,
      tenantC.id,
      null,
      [{ description: "Old draft work", quantity: 1, unitPriceCents: 10000 }],
      "Old draft invoice quote",
    );

    const draft = await createInvoiceFromQuote(clientC, tenantC.id, quoteDraft, TODAY);
    const sent = await createInvoiceFromQuote(clientC, tenantC.id, quoteSent, TODAY);
    const paid = await createInvoiceFromQuote(clientC, tenantC.id, quotePaid, "2026-11-01");
    const voided = await createInvoiceFromQuote(clientC, tenantC.id, quoteVoid, "2026-11-01");
    for (const result of [draft, sent, paid, voided]) {
      assert.equal(result.ok, true, JSON.stringify(result));
    }
    if (!draft.ok || !sent.ok || !paid.ok || !voided.ok) return;

    const draftDetail = await getCustomerInvoice(clientC, tenantC.id, draft.data.id, TODAY);
    assert.equal(draftDetail.ok && draftDetail.data?.dueDate, "2026-12-29");
    assert.equal(draftDetail.ok && draftDetail.data?.currency, "CAD");

    const sentState = await setCustomerInvoiceState(clientC, tenantC.id, sent.data.id, "sent");
    assert.equal(sentState.ok, true, JSON.stringify(sentState));

    const pastSent = await createInvoiceFromQuote(clientC, tenantC.id, quotePastSent, "2026-11-01");
    assert.equal(pastSent.ok, true, JSON.stringify(pastSent));
    if (!pastSent.ok) return;
    const pastState = await setCustomerInvoiceState(clientC, tenantC.id, pastSent.data.id, "sent");
    assert.equal(pastState.ok, true, JSON.stringify(pastState));
    const paidState = await setCustomerInvoiceState(clientC, tenantC.id, paid.data.id, "paid");
    assert.equal(paidState.ok, true, JSON.stringify(paidState));
    const voidState = await setCustomerInvoiceState(clientC, tenantC.id, voided.data.id, "void");
    assert.equal(voidState.ok, true, JSON.stringify(voidState));

    const oldDraft = await createInvoiceFromQuote(clientC, tenantC.id, quoteOldDraft, "2026-11-01");
    assert.equal(oldDraft.ok, true, JSON.stringify(oldDraft));
    if (!oldDraft.ok) return;

    const summary = await getCustomerInvoiceSummary(clientC, TODAY);
    assert.equal(summary.ok, true, JSON.stringify(summary));
    if (!summary.ok) return;
    // draft (100.00, due 12-29) + old draft (100.00, due 11-15) + sent (200.00, due 12-29)
    // + pastSent (200.00, due 11-15). The old draft is open but never past due.
    assert.equal(summary.data.openCount, 4, "paid and void rows are not counted");
    assert.equal(summary.data.openCents, 60000, "paid and void amounts are not added");
    assert.equal(summary.data.pastDueCount, 1, "only the sent row before today is past due");

    const oldDraftDetail = await getCustomerInvoice(clientC, tenantC.id, oldDraft.data.id, TODAY);
    assert.equal(oldDraftDetail.ok && oldDraftDetail.data?.state, "draft");
    assert.equal(oldDraftDetail.ok && oldDraftDetail.data?.dueDate < TODAY, true);
    assert.equal(oldDraftDetail.ok && oldDraftDetail.data?.pastDue, false, "a draft is never past due");
    const pastSentDetail = await getCustomerInvoice(clientC, tenantC.id, pastSent.data.id, TODAY);
    assert.equal(pastSentDetail.ok && pastSentDetail.data?.state, "sent");
    assert.equal(pastSentDetail.ok && pastSentDetail.data?.pastDue, true, "a sent invoice past its due day is past due");

    const openSent = await listCustomerInvoices(clientC, tenantC.id, TODAY, { state: "sent" });
    assert.equal(openSent.ok, true, JSON.stringify(openSent));
    if (openSent.ok) {
      assert.equal(openSent.data.total, 2);
      assert.equal(openSent.data.rows.every((row) => row.state === "sent"), true);
    }
    const paidList = await listCustomerInvoices(clientC, tenantC.id, TODAY, { state: "paid" });
    assert.equal(paidList.ok, true, JSON.stringify(paidList));
    if (paidList.ok) assert.equal(paidList.data.total, 1);
    const all = await listCustomerInvoices(clientC, tenantC.id, TODAY);
    assert.equal(all.ok, true, JSON.stringify(all));
    if (all.ok) {
      assert.equal(all.data.total, 6, "all states stay in the full list");
      const oldDraftRow = all.data.rows.find((row) => row.id === oldDraft.data.id);
      const pastSentRow = all.data.rows.find((row) => row.id === pastSent.data.id);
      assert.equal(oldDraftRow?.pastDue, false, "the old draft row is not marked past due");
      assert.equal(pastSentRow?.pastDue, true, "the old sent row is marked past due");
    }
  });

  test("the invoice page names the quote it came from and the quote page offers Make an invoice", async () => {
    const detail = await getCustomerInvoice(clientA, tenantA.id, invoiceA.id, TODAY);
    assert.equal(detail.ok, true, JSON.stringify(detail));
    if (!detail.ok || !detail.data) return;
    assert.equal(detail.data.quoteId, quoteA);
    assert.equal(detail.data.quoteTitle, "Brakes and discs");
    assert.match(String(detail.data.quoteNumber), /^Q-\d+$/);

    const page = readFileSync("app/(client)/invoices/[id]/page.tsx", "utf8");
    const header = readFileSync("components/client/invoices/InvoiceHeaderCard.tsx", "utf8");
    const historyCard = readFileSync("components/client/invoices/InvoiceHistoryCard.tsx", "utf8");
    const historyList = readFileSync("components/shared/RecordHistoryCard.tsx", "utf8");
    assert.match(page, /InvoiceHeaderCard/);
    assert.match(header, /From quote/);
    assert.match(header, /href=\{quoteHref\}/);
    assert.match(header, /invoice\.quoteNumber/);

    const quotePage = readFileSync("app/(client)/quotes/[id]/page.tsx", "utf8");
    assert.match(quotePage, /MakeInvoiceButton/);
    assert.match(quotePage, /data\.status === "accepted"/);
    assert.match(quotePage, /href="\/invoices"/);
    assert.match(page, /InvoiceHistoryCard/);
    assert.match(page, /sentAt: data\.sentAt/);
    assert.match(historyCard, /RecordHistoryCard/);
    assert.match(historyList, /formatDateTime\(entry\.at, timeZone\)/, "the sent line shows when it went out");
  });

  test("Send this invoice emails the link, marks it sent and cannot send it twice", async () => {
    // The same two lines and note as quote A, from its own quote, so the PDF
    // reads the same words the customer agreed to.
    const sendQuote = await makeAcceptedQuote(
      clientA,
      tenantA.id,
      personA,
      [
        { description: `Brake pads ${stamp}`, quantity: 2, unitPriceCents: 2500 },
        { description: "Labour", quantity: 1.5, unitPriceCents: 10000 },
      ],
      "Brakes and discs",
      "Parts arrive on Monday.",
    );
    const made = await createInvoiceFromQuote(clientA, tenantA.id, sendQuote, TODAY);
    assert.equal(made.ok, true, JSON.stringify(made));
    if (!made.ok) return;

    const provider = createTestProvider({ ok: true, providerMessageId: "invoice-1" });
    const sent = await sendInvoiceToCustomer(service, {
      tenant: {
        id: tenantA.id,
        business_name: tenantA.business_name,
        currency_code: "USD",
      },
      invoiceId: made.data.id,
      from: "shop@example.com",
      now: NOW,
      provider,
    });
    assert.equal(sent.status, "sent", JSON.stringify(sent));
    assert.equal(provider.calls.length, 1, "one mail leaves");

    const { data: row, error: rowError } = await service
      .from("customer_invoices")
      .select("number, state, token, sent_at")
      .eq("id", made.data.id)
      .single();
    assert.equal(rowError, null, String(rowError));
    assert.equal(row.state, "sent", "the same step marks the invoice sent");
    assert.match(row.token, /^[0-9a-f]{48}$/, "the token is long and random-looking");
    assert.equal(new Date(row.sent_at).toISOString(), NOW.toISOString());

    const mail = provider.calls[0];
    assert.ok(mail.from.includes(tenantA.business_name), "the business name is the sender");
    assert.equal(mail.envelope.to[0], personAEmail);
    assert.ok(mail.text.includes(row.number), "the mail names the invoice");
    assert.ok(mail.text.includes("$200.00"), "the mail names the total");
    assert.ok(mail.text.includes("/i/"), "the mail carries the invoice link");
    assert.ok(mail.text.includes(INVOICE_PUBLIC.billed));

    assert.equal(mail.attachments.length, 1, "one invoice PDF is attached");
    const pdf = mail.attachments[0];
    assert.equal(pdf.filename, invoicePdfFilename(row.number, "Quinn Buyer"));
    assert.ok(pdf.filename.includes(row.number), "the filename names the invoice");
    assert.ok(pdf.filename.includes("Quinn-Buyer"), "the filename names the customer");
    assert.notEqual(pdf.filename.toLowerCase(), "invoice.pdf");
    assert.equal(pdf.contentType, "application/pdf");
    const pdfBytes = Buffer.from(pdf.content);
    assert.equal(pdfBytes.subarray(0, 5).toString("latin1"), "%PDF-");
    assert.match(mail.raw, /Content-Type: multipart\/mixed/);
    assert.ok(mail.raw.includes(`filename="${pdf.filename}"`), "the MIME carries the same filename");
    const pdfWords = pdfText(pdfBytes);
    for (const expected of [
      tenantA.business_name,
      row.number,
      "Quinn Buyer",
      `Buyer Co ${stamp}`,
      `Brake pads ${stamp}`,
      "Labour",
      "$25.00",
      "$50.00",
      "$100.00",
      "$150.00",
      "$200.00",
      "$0.00",
      "Dec 15, 2026",
      "Dec 29, 2026",
      "Total",
      "Paid",
      "Still owed",
    ]) {
      assert.ok(pdfWords.includes(expected), `the PDF shows ${expected}`);
    }

    const opened = await getCustomerInvoiceByToken(service, row.token);
    assert.equal(opened.ok, true, JSON.stringify(opened));
    if (!opened.ok) return;
    assert.equal(opened.data.state, "open");
    assert.equal(opened.data.businessName, tenantA.business_name);
    assert.equal(opened.data.number, row.number);
    assert.equal(opened.data.personName, "Quinn Buyer");
    assert.equal(opened.data.dueDate, "2026-12-29");
    assert.equal(opened.data.totalCents, 20000);
    assert.equal(opened.data.lines.length, 2);

    const sheet = invoiceSheet(opened.data);
    assert.ok(sheet, "an open link has a sheet");
    const html = renderToStaticMarkup(createElement(InvoiceSheetView, { sheet }));
    assert.ok(html.includes(tenantA.business_name));
    assert.ok(html.includes(row.number));
    assert.ok(html.includes("Quinn Buyer"));
    assert.ok(html.includes("Dec 29, 2026"), "the due day is on the page");
    assert.ok(html.includes("$200.00"), "the total is on the page");
    assert.ok(html.includes(INVOICE_PUBLIC.billed), "the quiet line is on the page");
    assert.equal(JSON.stringify(opened.data).includes("application/pdf"), false);
    assert.equal(JSON.stringify(opened.data).includes(pdf.filename), false);
    assert.equal(JSON.stringify(opened.data).includes("attachment"), false);
    assert.doesNotMatch(html, /application\/pdf|\.pdf|attachment/i, "the public page carries no PDF or file");
    const publicPage = readFileSync("app/i/[token]/page.tsx", "utf8");
    assert.doesNotMatch(publicPage, /pdf|attachment/i, "the public page source does not serve a PDF");
    const sheetSource = readFileSync("lib/invoice-sheet.ts", "utf8");
    assert.doesNotMatch(sheetSource, /pdf|attachment/i, "the public sheet has no PDF field");

    const { data: tenantAFull, error: tenantAError } = await service
      .from("tenants")
      .select("id, business_name, logo_url, theme, mode")
      .eq("id", tenantA.id)
      .single();
    assert.equal(tenantAError, null, String(tenantAError));
    const ownPdf = await buildInvoicePdfForBusiness(service, tenantAFull, made.data.id, TODAY);
    assert.equal(ownPdf.ok, true, JSON.stringify(ownPdf));
    if (ownPdf.ok && ownPdf.data) {
      assert.equal(ownPdf.data.fileName, invoicePdfFilename(row.number, "Quinn Buyer"));
      assert.equal(ownPdf.data.bytes.subarray(0, 5).toString("latin1"), "%PDF-");
      assert.match(ownPdf.data.bytes.toString("latin1"), /SFUIText/);
    }

    const againProvider = createTestProvider({ ok: true, providerMessageId: "invoice-2" });
    const again = await sendInvoiceToCustomer(service, {
      tenant: {
        id: tenantA.id,
        business_name: tenantA.business_name,
        currency_code: "USD",
      },
      invoiceId: made.data.id,
      from: "shop@example.com",
      now: new Date(NOW.getTime() + 60_000),
      provider: againProvider,
    });
    assert.equal(again.status, "failed", "a second press is refused");
    assert.equal(againProvider.calls.length, 0, "no second mail leaves");
    const { data: after } = await service
      .from("customer_invoices")
      .select("state, token, sent_at")
      .eq("id", made.data.id)
      .single();
    assert.equal(after.state, "sent");
    assert.equal(after.token, row.token, "the first link stays as it was");
    assert.equal(after.sent_at, row.sent_at, "the sent time stays as it was");
  });

  test("a refused invoice mail keeps the draft and the failed mail, and a later try sends once", async () => {
    const made = await makeExtraInvoice("refused mail");
    assert.equal(made.ok, true, JSON.stringify(made));
    if (!made.ok) return;

    const subject = `${tenantA.business_name}: invoice ${made.data.number}`;
    const bad = createTestProvider({ ok: false, reason: "rejected", status: 422 });
    const failed = await sendInvoiceToCustomer(service, {
      tenant: {
        id: tenantA.id,
        business_name: tenantA.business_name,
        currency_code: "USD",
      },
      invoiceId: made.data.id,
      from: "shop@example.com",
      now: NOW,
      provider: bad,
    });
    assert.equal(failed.status, "failed", JSON.stringify(failed));
    assert.equal(bad.calls.length, 1);
    assert.equal(bad.calls[0].attachments.length, 1, "a refused send still built and carried the PDF");

    const { data: kept } = await service
      .from("customer_invoices")
      .select("state, token, sent_at")
      .eq("id", made.data.id)
      .single();
    assert.equal(kept.state, "draft", "a refused mail leaves the invoice a draft");
    assert.equal(kept.token, null, "no link is left behind");
    assert.equal(kept.sent_at, null);

    const { data: failedMessage, error: messageError } = await service
      .from("messages")
      .select("id, status, body, subject")
      .eq("tenant_id", tenantA.id)
      .eq("subject", subject)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    assert.equal(messageError, null, String(messageError));
    assert.equal(failedMessage?.status, "failed", "the whole mail is kept as a failed message");
    assert.ok(failedMessage?.body.includes("/i/"), "the kept mail still has the link");

    const { data: heldMail, error: heldError } = await service
      .from("mail_messages")
      .select("state, address, subject, body_text")
      .eq("tenant_id", tenantA.id)
      .eq("subject", subject)
      .eq("state", "held")
      .maybeSingle();
    assert.equal(heldError, null, String(heldError));
    assert.ok(heldMail, "a refused address also uses the held-mail path");
    assert.equal(heldMail.address, personAEmail);
    assert.ok(heldMail.body_text.includes("/i/"), "the held mail keeps the link");

    const provider = createTestProvider({ ok: true, providerMessageId: "invoice-retry" });
    const retry = await sendInvoiceToCustomer(service, {
      tenant: {
        id: tenantA.id,
        business_name: tenantA.business_name,
        currency_code: "USD",
      },
      invoiceId: made.data.id,
      from: "shop@example.com",
      now: new Date(NOW.getTime() + 60_000),
      provider,
    });
    assert.equal(retry.status, "sent", JSON.stringify(retry));
    assert.equal(provider.calls.length, 1, "a later try sends once");
    assert.equal(provider.calls[0].attachments.length, 1, "the retry still carries the PDF");
    const { data: sentRow } = await service
      .from("customer_invoices")
      .select("state, token, sent_at")
      .eq("id", made.data.id)
      .single();
    assert.equal(sentRow.state, "sent");
    assert.ok(sentRow.token);
    assert.ok(sentRow.sent_at);
  });

  test("a public link opens only its own invoice, and void, paid and wrong links read as expected", async () => {
    const quoteB = await makeAcceptedQuote(
      clientB,
      tenantB.id,
      personB,
      [{ description: `Secret work ${stamp}`, quantity: 1, unitPriceCents: 7777 }],
      "Other business quote",
    );
    const madeB = await createInvoiceFromQuote(clientB, tenantB.id, quoteB, TODAY);
    assert.equal(madeB.ok, true, JSON.stringify(madeB));
    if (!madeB.ok) return;
    const providerB = createTestProvider({ ok: true, providerMessageId: "invoice-b" });
    const sentB = await sendInvoiceToCustomer(service, {
      tenant: {
        id: tenantB.id,
        business_name: tenantB.business_name,
        currency_code: "USD",
      },
      invoiceId: madeB.data.id,
      from: "other@example.com",
      now: NOW,
      provider: providerB,
    });
    assert.equal(sentB.status, "sent", JSON.stringify(sentB));
    const { data: rowB } = await service
      .from("customer_invoices")
      .select("token, number")
      .eq("id", madeB.data.id)
      .single();

    const viewB = await getCustomerInvoiceByToken(service, rowB.token);
    assert.equal(viewB.ok, true, JSON.stringify(viewB));
    if (!viewB.ok) return;
    assert.equal(viewB.data.state, "open");
    assert.equal(viewB.data.businessName, tenantB.business_name);
    assert.equal(viewB.data.number, rowB.number);
    assert.equal(viewB.data.personName, "Other Buyer");
    assert.equal(JSON.stringify(viewB.data).includes("Quinn Buyer"), false);
    assert.equal(JSON.stringify(viewB.data).includes(tenantA.business_name), false);
    assert.equal(JSON.stringify(viewB.data).includes(`Brake pads ${stamp}`), false);

    const { data: rowA } = await service
      .from("customer_invoices")
      .select("token, number")
      .eq("id", invoiceA.id)
      .single();
    assert.match(rowA.token, /^[0-9a-f]{48}$/, "marking sent gives a link token too");
    const viewA = await getCustomerInvoiceByToken(service, rowA.token);
    assert.equal(viewA.ok, true, JSON.stringify(viewA));
    if (!viewA.ok) return;
    assert.equal(viewA.data.state, "paid", "a paid invoice opens as paid");
    const paidSheet = invoiceSheet(viewA.data);
    assert.ok(paidSheet);
    assert.equal(paidSheet.message, INVOICE_PUBLIC.paid);
    assert.equal(JSON.stringify(viewA.data).includes("Other Buyer"), false);
    assert.equal(JSON.stringify(viewA.data).includes(tenantB.business_name), false);
    assert.equal(JSON.stringify(viewA.data).includes(`Secret work ${stamp}`), false);

    const madeVoid = await makeExtraInvoice("void link");
    assert.equal(madeVoid.ok, true, JSON.stringify(madeVoid));
    if (!madeVoid.ok) return;
    const sentState = await setCustomerInvoiceState(clientA, tenantA.id, madeVoid.data.id, "sent");
    assert.equal(sentState.ok, true, JSON.stringify(sentState));
    const { data: voidRow } = await service
      .from("customer_invoices")
      .select("token")
      .eq("id", madeVoid.data.id)
      .single();
    assert.match(voidRow.token, /^[0-9a-f]{48}$/);
    const beforeVoid = await getCustomerInvoiceByToken(service, voidRow.token);
    assert.equal(beforeVoid.ok && beforeVoid.data.state, "open");

    const voidState = await setCustomerInvoiceState(clientA, tenantA.id, madeVoid.data.id, "void");
    assert.equal(voidState.ok, true, JSON.stringify(voidState));
    const afterVoid = await getCustomerInvoiceByToken(service, voidRow.token);
    assert.equal(afterVoid.ok, true, JSON.stringify(afterVoid));
    if (afterVoid.ok) {
      assert.equal(afterVoid.data.state, "unknown", "a void invoice's link stops working");
      assert.equal(invoiceSheet(afterVoid.data), null);
    }

    const wrong = await getCustomerInvoiceByToken(service, "f".repeat(48));
    assert.equal(wrong.ok, true, JSON.stringify(wrong));
    if (wrong.ok) {
      assert.equal(wrong.data.state, "unknown", "a fake token reads the same as a void one");
      assert.equal(invoiceSheet(wrong.data), null);
    }
    assert.equal(
      INVOICE_PUBLIC.cancelled,
      "This invoice was cancelled. You do not need to pay it.",
    );
    assert.equal(INVOICE_PUBLIC.paid, "This invoice is paid. Thank you.");
    assert.equal(
      INVOICE_PUBLIC.billed,
      "This is what you were billed. Contact the business to pay.",
    );

    const pageSource = readFileSync("app/i/[token]/page.tsx", "utf8");
    assert.doesNotMatch(pageSource, /getClientSession|requireClient/, "the page needs no sign-in");
    assert.match(pageSource, /getAdminSupabase/);
    assert.match(pageSource, /getCustomerInvoiceByToken/);
    assert.match(pageSource, /INVOICE_PUBLIC\.unavailable/);
    assert.match(pageSource, /InvoiceSheetView/);
    const sheetSource = readFileSync("lib/invoice-sheet.ts", "utf8");
    assert.match(sheetSource, /INVOICE_PUBLIC\.billed/);
    assert.match(sheetSource, /INVOICE_PUBLIC\.paid/);
  });

  async function makeSentPaymentInvoice(amountCents, title) {
    const quoteId = await makeAcceptedQuote(
      clientA,
      tenantA.id,
      personA,
      [{ description: title, quantity: 1, unitPriceCents: amountCents }],
      title,
    );
    const made = await createInvoiceFromQuote(clientA, tenantA.id, quoteId, TODAY);
    assert.equal(made.ok, true, JSON.stringify(made));
    if (!made.ok) throw new Error("payment test invoice was not made");
    const sent = await setCustomerInvoiceState(clientA, tenantA.id, made.data.id, "sent");
    assert.equal(sent.ok, true, JSON.stringify(sent));
    return made.data.id;
  }

  test("a payment saves, lowers what is owed, and the public page, list and summary follow", async () => {
    assert.equal(
      invoiceBalanceWords(250000, 400000, 150000, "USD"),
      "Paid $2,500 of $4,000. $1,500 still owed.",
    );
    const invoiceId = await makeSentPaymentInvoice(400000, `Website build ${stamp}`);

    const beforeDetail = await getCustomerInvoice(clientA, tenantA.id, invoiceId, TODAY);
    assert.equal(beforeDetail.ok, true, JSON.stringify(beforeDetail));
    if (!beforeDetail.ok || !beforeDetail.data) return;
    assert.equal(beforeDetail.data.paidCents, 0);
    assert.equal(beforeDetail.data.owedCents, 400000, "an invoice with no payments reads fully owed");
    assert.deepEqual(beforeDetail.data.payments, []);
    const beforeList = await listCustomerInvoices(clientA, tenantA.id, TODAY);
    assert.equal(beforeList.ok, true, JSON.stringify(beforeList));
    if (!beforeList.ok) return;
    const beforeRow = beforeList.data.rows.find((row) => row.id === invoiceId);
    assert.equal(beforeRow?.owedCents, 400000, "the list row reads fully owed before a payment");

    const beforeSummary = await getCustomerInvoiceSummary(clientA, TODAY);
    assert.equal(beforeSummary.ok, true, JSON.stringify(beforeSummary));
    if (!beforeSummary.ok) return;

    const saved = await recordCustomerInvoicePayment(clientA, tenantA.id, invoiceId, {
      amountCents: 250000,
      paidOn: TODAY,
      method: "bank_transfer",
      note: "First part",
    });
    assert.equal(saved.ok, true, JSON.stringify(saved));
    if (!saved.ok) return;

    const detail = await getCustomerInvoice(clientA, tenantA.id, invoiceId, TODAY);
    assert.equal(detail.ok, true, JSON.stringify(detail));
    if (!detail.ok || !detail.data) return;
    assert.equal(detail.data.state, "sent", "a part payment leaves the invoice sent");
    assert.equal(detail.data.paidCents, 250000);
    assert.equal(detail.data.owedCents, 150000, "the saved payment lowers what is owed");
    assert.equal(detail.data.paidByPayments, false);
    assert.equal(detail.data.payments.length, 1);
    assert.equal(detail.data.payments[0].amountCents, 250000);
    assert.equal(detail.data.payments[0].paidOn, TODAY);
    assert.equal(detail.data.payments[0].methodWords, "Bank transfer");
    assert.equal(detail.data.payments[0].note, "First part");

    const stored = await service
      .from("customer_invoice_payments")
      .select("id, tenant_id, invoice_id, amount_cents, paid_on, method, note, recorded_by")
      .eq("id", saved.data.id)
      .single();
    assert.equal(stored.error, null, String(stored.error));
    assert.equal(stored.data.tenant_id, tenantA.id);
    assert.equal(stored.data.invoice_id, invoiceId);
    assert.equal(Number(stored.data.amount_cents), 250000);
    assert.equal(stored.data.paid_on, TODAY);
    assert.equal(stored.data.method, "bank_transfer");
    assert.equal(stored.data.note, "First part");
    assert.ok(stored.data.recorded_by, "the payment stores who recorded it");

    const afterSummary = await getCustomerInvoiceSummary(clientA, TODAY);
    assert.equal(afterSummary.ok, true, JSON.stringify(afterSummary));
    if (!afterSummary.ok) return;
    assert.equal(afterSummary.data.openCount, beforeSummary.data.openCount);
    assert.equal(
      afterSummary.data.openCents,
      beforeSummary.data.openCents - 250000,
      "the summary counts what is still owed, not the full total",
    );

    const list = await listCustomerInvoices(clientA, tenantA.id, TODAY, { state: "sent" });
    assert.equal(list.ok, true, JSON.stringify(list));
    if (!list.ok) return;
    const row = list.data.rows.find((entry) => entry.id === invoiceId);
    assert.equal(row?.totalCents, 400000);
    assert.equal(row?.paidCents, 250000);
    assert.equal(row?.owedCents, 150000, "the list row shows what is still owed");

    const tokenRow = await service
      .from("customer_invoices")
      .select("token")
      .eq("id", invoiceId)
      .single();
    assert.equal(tokenRow.error, null, String(tokenRow.error));
    const view = await getCustomerInvoiceByToken(service, tokenRow.data.token);
    assert.equal(view.ok, true, JSON.stringify(view));
    if (!view.ok) return;
    assert.equal(view.data.state, "open");
    assert.equal(view.data.totalCents, 400000);
    assert.equal(view.data.paidCents, 250000);
    assert.equal(view.data.owedCents, 150000, "the public page reads what is still owed");
    const sheet = invoiceSheet(view.data);
    assert.ok(sheet);
    assert.equal(sheet.showBalance, true);
    assert.equal(sheet.paidWords, "$2,500.00");
    assert.equal(sheet.owedWords, "$1,500.00");
    assert.equal(sheet.message, INVOICE_PUBLIC.billed);
    const html = renderToStaticMarkup(createElement(InvoiceSheetView, { sheet }));
    assert.match(html, /Still owed/);
    assert.match(html, /\$1,500\.00/);
    assert.match(html, /This is what you were billed\. Contact the business to pay\./);
    assert.doesNotMatch(html, /pay online|bank details|payment advice/i, "no payment advice is added");
  });

  test("a payment above what is left, zero or not a number is refused and writes nothing", async () => {
    const invoiceId = await makeSentPaymentInvoice(400000, `Refusal check ${stamp}`);
    const first = await recordCustomerInvoicePayment(clientA, tenantA.id, invoiceId, {
      amountCents: 250000,
      paidOn: TODAY,
      method: "bank_transfer",
    });
    assert.equal(first.ok, true, JSON.stringify(first));

    const zeroInput = parseInvoicePaymentAmount("0", 150000, "USD");
    assert.equal(zeroInput.ok, false);
    if (!zeroInput.ok) {
      assert.match(zeroInput.error, /zero/i);
      assert.match(zeroInput.error, /above zero/i, "the refusal says what to do");
    }
    const aboveInput = parseInvoicePaymentAmount("1500.01", 150000, "USD");
    assert.equal(aboveInput.ok, false);
    if (!aboveInput.ok) {
      assert.match(aboveInput.error, /\$1,500/);
      assert.match(aboveInput.error, /still owed/i);
      assert.match(aboveInput.error, /or less/i, "the refusal says what to do");
    }
    const nanInput = parseInvoicePaymentAmount("not a number", 150000, "USD");
    assert.equal(nanInput.ok, false);
    if (!nanInput.ok) {
      assert.match(nanInput.error, /not a number/i);
      assert.match(nanInput.error, /2500 or 2500\.00/);
    }

    const tooHigh = await recordCustomerInvoicePayment(clientA, tenantA.id, invoiceId, {
      amountCents: 150001,
      paidOn: TODAY,
      method: "cash",
    });
    assert.equal(tooHigh.ok, false, "a payment above what is left is refused");
    if (!tooHigh.ok) {
      assert.match(JSON.stringify(tooHigh.error), /above what is still owed/i);
    }
    const zero = await recordCustomerInvoicePayment(clientA, tenantA.id, invoiceId, {
      amountCents: 0,
      paidOn: TODAY,
      method: "cash",
    });
    assert.equal(zero.ok, false, "a zero payment is refused");
    if (!zero.ok) assert.match(JSON.stringify(zero.error), /above zero/i);
    const negative = await recordCustomerInvoicePayment(clientA, tenantA.id, invoiceId, {
      amountCents: -500,
      paidOn: TODAY,
      method: "cash",
    });
    assert.equal(negative.ok, false, "a negative payment is refused");

    const rows = await service
      .from("customer_invoice_payments")
      .select("id")
      .eq("invoice_id", invoiceId);
    assert.equal(rows.error, null, String(rows.error));
    assert.equal(rows.data.length, 1, "a refused payment writes nothing");
    const detail = await getCustomerInvoice(clientA, tenantA.id, invoiceId, TODAY);
    assert.equal(detail.ok && detail.data?.state, "sent");
    assert.equal(detail.ok && detail.data?.paidCents, 250000);
    assert.equal(detail.ok && detail.data?.owedCents, 150000);
  });

  test("only this business takes its payments and a Member is refused", async () => {
    const invoiceId = await makeSentPaymentInvoice(100000, `Scope check ${stamp}`);

    const cross = await recordCustomerInvoicePayment(clientB, tenantB.id, invoiceId, {
      amountCents: 10000,
      paidOn: TODAY,
      method: "cash",
    });
    assert.equal(cross.ok, false, "another business cannot pay this business's invoice");
    const wrongTenant = await recordCustomerInvoicePayment(clientB, tenantA.id, invoiceId, {
      amountCents: 10000,
      paidOn: TODAY,
      method: "cash",
    });
    assert.equal(wrongTenant.ok, false);
    assert.match(JSON.stringify(wrongTenant.error), /CRM_UNAUTHORIZED/);

    const direct = await clientB.from("customer_invoice_payments").insert({
      tenant_id: tenantA.id,
      invoice_id: invoiceId,
      amount_cents: 10000,
      paid_on: TODAY,
      method: "cash",
    });
    assert.notEqual(direct.error, null, "another business cannot write a payment row directly");

    const member = await recordCustomerInvoicePayment(clientAMember, tenantA.id, invoiceId, {
      amountCents: 10000,
      paidOn: TODAY,
      method: "cash",
    });
    assert.equal(member.ok, false, "a Member is refused where the role rule says so");
    assert.match(JSON.stringify(member.error), /CRM_UNAUTHORIZED/);
    const memberInsert = await clientAMember.from("customer_invoice_payments").insert({
      tenant_id: tenantA.id,
      invoice_id: invoiceId,
      amount_cents: 10000,
      paid_on: TODAY,
      method: "cash",
    });
    assert.notEqual(memberInsert.error, null, "a Member cannot write a payment row directly");

    const none = await service
      .from("customer_invoice_payments")
      .select("id")
      .eq("invoice_id", invoiceId);
    assert.equal(none.error, null, String(none.error));
    assert.equal(none.data.length, 0, "refused attempts write nothing");

    const owner = await recordCustomerInvoicePayment(clientA, tenantA.id, invoiceId, {
      amountCents: 10000,
      paidOn: TODAY,
      method: "cheque",
    });
    assert.equal(owner.ok, true, JSON.stringify(owner));
    if (!owner.ok) return;

    const memberRead = await clientAMember
      .from("customer_invoice_payments")
      .select("id")
      .eq("invoice_id", invoiceId);
    assert.equal(memberRead.error, null, String(memberRead.error));
    assert.equal(memberRead.data.length, 1, "a Member in this business can read its payments");
    const memberChange = await clientAMember
      .from("customer_invoice_payments")
      .update({ amount_cents: 1 })
      .eq("id", owner.data.id);
    assert.notEqual(memberChange.error, null, "a payment cannot be changed in place");

    const crossRemove = await removeCustomerInvoicePayment(clientB, tenantB.id, owner.data.id);
    assert.equal(crossRemove.ok, false, "another business cannot remove this payment");
    const stillThere = await service
      .from("customer_invoice_payments")
      .select("id")
      .eq("id", owner.data.id)
      .maybeSingle();
    assert.ok(stillThere.data, "the payment is still stored");
  });

  test("parts add up to paid and removal returns only payment-paid invoices to sent", async () => {
    const invoiceId = await makeSentPaymentInvoice(100000, `Parts add up ${stamp}`);
    const first = await recordCustomerInvoicePayment(clientA, tenantA.id, invoiceId, {
      amountCents: 40000,
      paidOn: "2026-12-10",
      method: "card",
    });
    assert.equal(first.ok, true, JSON.stringify(first));
    const onePart = await getCustomerInvoice(clientA, tenantA.id, invoiceId, TODAY);
    assert.equal(onePart.ok && onePart.data?.state, "sent");
    assert.equal(onePart.ok && onePart.data?.paidCents, 40000);
    assert.equal(onePart.ok && onePart.data?.owedCents, 60000);

    const second = await recordCustomerInvoicePayment(clientA, tenantA.id, invoiceId, {
      amountCents: 60000,
      paidOn: TODAY,
      method: "Bank transfer",
    });
    assert.equal(second.ok, true, JSON.stringify(second));
    const paid = await getCustomerInvoice(clientA, tenantA.id, invoiceId, TODAY);
    assert.equal(paid.ok, true, JSON.stringify(paid));
    if (!paid.ok || !paid.data) return;
    assert.equal(paid.data.state, "paid", "the invoice flips to paid when the parts add up");
    assert.equal(paid.data.paidByPayments, true);
    assert.ok(paid.data.paidAt, "the paid day is stored");
    assert.equal(paid.data.paidCents, 100000);
    assert.equal(paid.data.owedCents, 0);
    assert.equal(paid.data.payments.length, 2);
    assert.equal(paid.data.payments.some((payment) => payment.methodWords === "Bank transfer"), true);

    const tokenRow = await service
      .from("customer_invoices")
      .select("token")
      .eq("id", invoiceId)
      .single();
    const paidView = await getCustomerInvoiceByToken(service, tokenRow.data.token);
    assert.equal(paidView.ok && paidView.data.state, "paid");
    assert.equal(paidView.ok && paidView.data.owedCents, 0);
    const paidSheet = paidView.ok ? invoiceSheet(paidView.data) : null;
    assert.equal(paidSheet?.message, INVOICE_PUBLIC.paid);

    const extra = await recordCustomerInvoicePayment(clientA, tenantA.id, invoiceId, {
      amountCents: 100,
      paidOn: TODAY,
      method: "cash",
    });
    assert.equal(extra.ok, false, "a paid invoice takes no more payments");
    if (!extra.ok) assert.match(JSON.stringify(extra.error), /paid invoice takes no more payments/i);
    const stillTwo = await service
      .from("customer_invoice_payments")
      .select("id")
      .eq("invoice_id", invoiceId);
    assert.equal(stillTwo.data.length, 2, "the refused payment on a paid invoice writes nothing");

    assert.equal(
      INVOICE_PAYMENT.removePaidByPayments("$600", "$600"),
      "This removes the $600 payment. The invoice goes back to Sent and $600 will still be owed.",
    );
    assert.equal(
      INVOICE_PAYMENT.removePaidByHand("$100"),
      "This removes the $100 payment. The invoice stays Paid because it was marked paid by hand.",
    );
    assert.match(INVOICE_PAYMENT.removeOpen("$250", "Sent", "$350"), /stays Sent and \$350/);

    const removed = await removeCustomerInvoicePayment(
      clientA,
      tenantA.id,
      second.data.id,
    );
    assert.equal(removed.ok, true, JSON.stringify(removed));
    if (removed.ok) assert.equal(removed.data, "sent", "removing the last part returns it to sent");
    const afterRemove = await getCustomerInvoice(clientA, tenantA.id, invoiceId, TODAY);
    assert.equal(afterRemove.ok && afterRemove.data?.state, "sent");
    assert.equal(afterRemove.ok && afterRemove.data?.paidByPayments, false);
    assert.equal(afterRemove.ok && afterRemove.data?.paidAt, null, "the paid day is cleared");
    assert.equal(afterRemove.ok && afterRemove.data?.paidCents, 40000);
    assert.equal(afterRemove.ok && afterRemove.data?.owedCents, 60000);
    assert.equal(afterRemove.ok && afterRemove.data?.payments.length, 1);
    const openView = await getCustomerInvoiceByToken(service, tokenRow.data.token);
    assert.equal(openView.ok && openView.data.state, "open");
    assert.equal(openView.ok && openView.data.owedCents, 60000);

    // A manually paid invoice stays paid even when its payment row is removed.
    const manualId = await makeSentPaymentInvoice(100000, `Manual paid keeps ${stamp}`);
    const partial = await recordCustomerInvoicePayment(clientA, tenantA.id, manualId, {
      amountCents: 10000,
      paidOn: TODAY,
      method: "cash",
    });
    assert.equal(partial.ok, true, JSON.stringify(partial));
    const manualPaid = await setCustomerInvoiceState(clientA, tenantA.id, manualId, "paid");
    assert.equal(manualPaid.ok, true, JSON.stringify(manualPaid));
    const manualBefore = await getCustomerInvoice(clientA, tenantA.id, manualId, TODAY);
    assert.equal(manualBefore.ok && manualBefore.data?.state, "paid");
    assert.equal(manualBefore.ok && manualBefore.data?.paidByPayments, false);
    assert.equal(manualBefore.ok && manualBefore.data?.owedCents, 0);
    if (!manualBefore.ok || !manualBefore.data) return;
    const removedManual = await removeCustomerInvoicePayment(
      clientA,
      tenantA.id,
      partial.data.id,
    );
    assert.equal(removedManual.ok, true, JSON.stringify(removedManual));
    if (removedManual.ok) assert.equal(removedManual.data, "paid", "a manual paid invoice stays paid");
    const manualAfter = await getCustomerInvoice(clientA, tenantA.id, manualId, TODAY);
    assert.equal(manualAfter.ok && manualAfter.data?.state, "paid");
    assert.equal(manualAfter.ok && manualAfter.data?.owedCents, 0);
    assert.equal(manualAfter.ok && manualAfter.data?.paidCents, 0);
    assert.equal(manualAfter.ok && manualAfter.data?.paidAt, manualBefore.data.paidAt);
    assert.equal(manualAfter.ok && manualAfter.data?.payments.length, 0);

    // A hand-paid invoice with no payment rows keeps reading as paid.
    const handId = await makeSentPaymentInvoice(50000, `Hand paid ${stamp}`);
    const handPaid = await setCustomerInvoiceState(clientA, tenantA.id, handId, "paid");
    assert.equal(handPaid.ok, true, JSON.stringify(handPaid));
    const handDetail = await getCustomerInvoice(clientA, tenantA.id, handId, TODAY);
    assert.equal(handDetail.ok && handDetail.data?.state, "paid");
    assert.equal(handDetail.ok && handDetail.data?.owedCents, 0);
    assert.equal(handDetail.ok && handDetail.data?.paidByPayments, false);
    assert.equal(handDetail.ok && handDetail.data?.payments.length, 0);
    const paidList = await listCustomerInvoices(clientA, tenantA.id, TODAY, { state: "paid" });
    assert.equal(paidList.ok, true, JSON.stringify(paidList));
    if (paidList.ok) {
      const handRow = paidList.data.rows.find((row) => row.id === handId);
      assert.equal(handRow?.owedCents, 0, "a hand-paid row still reads paid with nothing owed");
    }
  });
}
