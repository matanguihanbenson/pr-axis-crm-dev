import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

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
    setCustomerInvoiceState,
  } = await import("@/lib/db/customer-invoices");
  const { invoiceSummaryWords } = await import("@/lib/invoice-words");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const TODAY = "2026-12-15";
  const tenants = [];
  const users = [];
  let tenantA;
  let tenantB;
  let tenantC;
  let clientA;
  let clientB;
  let clientC;
  let personA;
  let personB;
  let companyA;
  let quoteA;
  let invoiceA;
  let invoiceA2;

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

  async function makeUser(tenantId, label) {
    const email = `invoices-${label}-${stamp}@example.com`;
    const password = `Invoices-${stamp}`;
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

  async function makePerson(tenantId, name, phone, companyId = null) {
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name,
        phone,
        source: "manual",
        ...(companyId ? { company_id: companyId } : {}),
      })
      .select("id")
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

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    tenantC = await makeTenant("c", "CAD");
    clientA = await makeUser(tenantA.id, "a");
    clientB = await makeUser(tenantB.id, "b");
    clientC = await makeUser(tenantC.id, "c");
    companyA = await makeCompany(tenantA.id, `Buyer Co ${stamp}`);
    personA = await makePerson(tenantA.id, "Quinn Buyer", `+1679${String(stamp).slice(-6)}`, companyA);
    personB = await makePerson(tenantB.id, "Other Buyer", `+1679${String(stamp).slice(-5)}3`);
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
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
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

    const repeated = await createInvoiceFromQuote(clientA, tenantA.id, quoteA, TODAY);
    assert.equal(repeated.ok, true, JSON.stringify(repeated));
    if (!repeated.ok) return;
    invoiceA2 = repeated.data;
    assert.equal(repeated.data.number, "INV-0002");
    assert.notEqual(repeated.data.id, invoiceA.id);
    const repeatedDetail = await getCustomerInvoice(clientA, tenantA.id, repeated.data.id, TODAY);
    assert.equal(repeatedDetail.ok, true, JSON.stringify(repeatedDetail));
    if (repeatedDetail.ok && repeatedDetail.data) {
      assert.equal(repeatedDetail.data.totalCents, 20000);
      assert.equal(repeatedDetail.data.quoteId, quoteA);
    }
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

    const [one, two] = await Promise.all([
      createInvoiceFromQuote(clientA, tenantA.id, quoteA, TODAY),
      createInvoiceFromQuote(clientA, tenantA.id, quoteA, TODAY),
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
    const draft = await createInvoiceFromQuote(clientA, tenantA.id, quoteA, TODAY);
    assert.equal(draft.ok, true, JSON.stringify(draft));
    if (!draft.ok) return;
    const removed = await service.from("customer_invoices").delete().eq("id", draft.data.id);
    assert.equal(removed.error, null, String(removed.error));
    const next = await createInvoiceFromQuote(clientA, tenantA.id, quoteA, TODAY);
    assert.equal(next.ok, true, JSON.stringify(next));
    if (!next.ok) return;
    assert.notEqual(next.data.number, draft.data.number, "a removed draft number is not reused");
    assert.equal(numbers.includes(next.data.number), false);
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

  test("the list summary adds only open rows and counts past-due ones", async () => {
    assert.equal(
      invoiceSummaryWords(4, 520000, 2, "USD"),
      "4 open, $5,200 unpaid. 2 past the due day.",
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

    const pastSent = await createInvoiceFromQuote(clientC, tenantC.id, quoteSent, "2026-11-01");
    assert.equal(pastSent.ok, true, JSON.stringify(pastSent));
    if (!pastSent.ok) return;
    const pastState = await setCustomerInvoiceState(clientC, tenantC.id, pastSent.data.id, "sent");
    assert.equal(pastState.ok, true, JSON.stringify(pastState));
    const paidState = await setCustomerInvoiceState(clientC, tenantC.id, paid.data.id, "paid");
    assert.equal(paidState.ok, true, JSON.stringify(paidState));
    const voidState = await setCustomerInvoiceState(clientC, tenantC.id, voided.data.id, "void");
    assert.equal(voidState.ok, true, JSON.stringify(voidState));

    const summary = await getCustomerInvoiceSummary(clientC, TODAY);
    assert.equal(summary.ok, true, JSON.stringify(summary));
    if (!summary.ok) return;
    // draft (100.00, due 12-29) + sent (200.00, due 12-29) + pastSent (200.00, due 11-15)
    assert.equal(summary.data.openCount, 3, "paid and void rows are not counted");
    assert.equal(summary.data.openCents, 50000, "paid and void amounts are not added");
    assert.equal(summary.data.pastDueCount, 1, "only the open row before today is past due");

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
    if (all.ok) assert.equal(all.data.total, 5, "all states stay in the full list");
  });

  test("the invoice page names the quote it came from and the quote page offers Make an invoice", async () => {
    const detail = await getCustomerInvoice(clientA, tenantA.id, invoiceA.id, TODAY);
    assert.equal(detail.ok, true, JSON.stringify(detail));
    if (!detail.ok || !detail.data) return;
    assert.equal(detail.data.quoteId, quoteA);
    assert.equal(detail.data.quoteTitle, "Brakes and discs");
    assert.match(String(detail.data.quoteNumber), /^Q-\d+$/);

    const page = readFileSync("app/(client)/invoices/[id]/page.tsx", "utf8");
    assert.match(page, /From quote/);
    assert.match(page, /href=\{`\/quotes\/\$\{data\.quoteId\}`\}/);
    assert.match(page, /data\.quoteNumber/);

    const quotePage = readFileSync("app/(client)/quotes/[id]/page.tsx", "utf8");
    assert.match(quotePage, /MakeInvoiceButton/);
    assert.match(quotePage, /data\.status === "accepted"/);
    assert.match(quotePage, /href="\/invoices"/);
  });
}
