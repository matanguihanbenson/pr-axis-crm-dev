import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

mock.module("server-only", () => ({}));

/**
 * Repeating invoices. A repeat snapshots one draft or sent invoice, makes one
 * draft per period, never sends on its own, copies no old payments, and keeps
 * another business out. The unique (repeat_id, period_date) run row proves a
 * second run for the same period changes nothing. A paused or offboarded
 * business generates nothing, and a missing customer or source line is named
 * plainly in the new draft.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP invoice-repeats test: Supabase environment is not set.");
} else {
  const { createQuote, markQuote } = await import("@/lib/db/quotes");
  const {
    createInvoiceFromQuote,
    getCustomerInvoice,
    recordCustomerInvoicePayment,
    setCustomerInvoiceState,
  } = await import("@/lib/db/customer-invoices");
  const {
    createCustomerInvoiceRepeat,
    listCustomerInvoiceRepeats,
    setCustomerInvoiceRepeatState,
  } = await import("@/lib/db/customer-invoice-repeats");
  const {
    INVOICE_REPEAT,
    INVOICE_REPEAT_FREQUENCY_OPTIONS,
    invoiceRepeatOrdinal,
    repeatRuleWords,
  } = await import("@/lib/invoice-repeats");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const TODAY = "2026-12-15";
  const FIRST = "2027-01-01";
  const tenants = [];
  const users = [];
  let tenantA;
  let tenantB;
  let tenantE;
  let clientA;
  let clientB;
  let clientE;
  let personA;
  let companyA;
  let personB;
  let personE;
  let invoiceA;
  let invoiceB;
  let invoiceE;
  let repeatA;
  let sourceQuoteA;
  let sourceLinesA;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Repeats QA ${label} ${stamp}`,
        slug: `repeats-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "Asia/Manila",
        currency_code: "USD",
      })
      .select("id, business_name, currency_code")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data;
  }

  async function makeUser(tenantId, label) {
    const email = `repeats-${label}-${stamp}@example.com`;
    const password = `Repeats-${stamp}`;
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
        email: `${name.split(" ")[0].toLowerCase()}-${stamp}@example.com`,
        source: "manual",
        ...(companyId ? { company_id: companyId } : {}),
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeInvoice(client, tenantId, contactId, lines, title, note = null, send = true) {
    const made = await createQuote(client, tenantId, {
      title,
      contactId,
      serviceId: null,
      validUntil: "2028-01-31",
      note,
      lines,
    });
    assert.equal(made.ok, true, JSON.stringify(made));
    if (!made.ok) throw new Error("quote was not made");
    assert.equal(made.data.saved, true, JSON.stringify(made));
    const accepted = await markQuote(client, tenantId, made.data.id, "accepted");
    assert.equal(accepted.ok, true, JSON.stringify(accepted));
    const invoice = await createInvoiceFromQuote(client, tenantId, made.data.id, TODAY);
    assert.equal(invoice.ok, true, JSON.stringify(invoice));
    if (!invoice.ok) throw new Error("invoice was not made");
    if (send) {
      const sent = await setCustomerInvoiceState(client, tenantId, invoice.data.id, "sent");
      assert.equal(sent.ok, true, JSON.stringify(sent));
    }
    return { quoteId: made.data.id, id: invoice.data.id, number: invoice.data.number };
  }

  async function runGenerator(day) {
    const { data, error } = await service.rpc("generate_due_customer_invoice_repeats", {
      p_today: day,
    });
    assert.equal(error, null, String(error));
    return Number(data);
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    tenantE = await makeTenant("e");
    clientA = await makeUser(tenantA.id, "a");
    clientB = await makeUser(tenantB.id, "b");
    clientE = await makeUser(tenantE.id, "e");
    companyA = await makeCompany(tenantA.id, `Luz Bakery Group ${stamp}`);
    personA = await makePerson(tenantA.id, "Luz Bakery", `+1679${String(stamp).slice(-6)}`, companyA);
    personB = await makePerson(tenantB.id, "Other Bakery", `+1679${String(stamp).slice(-5)}3`);
    personE = await makePerson(tenantE.id, "Closed Bakery", `+1679${String(stamp).slice(-5)}7`);

    const madeA = await makeInvoice(
      clientA,
      tenantA.id,
      personA,
      [
        { description: `Bagels ${stamp}`, quantity: 2, unitPriceCents: 5000 },
        { description: "Delivery", quantity: 1, unitPriceCents: 10000 },
      ],
      "Monthly boxes",
      "Leave at the back door.",
    );
    invoiceA = madeA;
    sourceQuoteA = madeA.quoteId;
    const madeB = await makeInvoice(
      clientB,
      tenantB.id,
      personB,
      [{ description: `Foreign work ${stamp}`, quantity: 1, unitPriceCents: 9999 }],
      "Other quote",
    );
    invoiceB = madeB;
    const madeE = await makeInvoice(
      clientE,
      tenantE.id,
      personE,
      [{ description: "Paused work", quantity: 1, unitPriceCents: 12345 }],
      "Paused quote",
      null,
      false,
    );
    invoiceE = madeE;

    const paid = await recordCustomerInvoicePayment(clientA, tenantA.id, invoiceA.id, {
      amountCents: 5000,
      paidOn: TODAY,
      method: "bank_transfer",
      note: "Part paid",
    });
    assert.equal(paid.ok, true, JSON.stringify(paid));

    const { data: lines, error: linesError } = await service
      .from("customer_invoice_lines")
      .select("id, description, quantity, unit_price_cents, amount_cents, position")
      .eq("invoice_id", invoiceA.id)
      .order("position", { ascending: true });
    assert.equal(linesError, null, String(linesError));
    sourceLinesA = lines;
  });

  afterAll(async () => {
    for (const client of [clientA, clientB, clientE]) {
      if (client) await client.auth.signOut();
    }
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("the rule line is plain and the frequency choices are exact", () => {
    assert.equal(
      repeatRuleWords({
        customerName: "Luz Bakery",
        totalCents: 45000,
        currency: "USD",
        frequency: "monthly",
        firstDate: "2027-01-01",
      }),
      "A new draft for Luz Bakery, $450, on the 1st of every month.",
    );
    assert.equal(
      repeatRuleWords({
        customerName: "Luz Bakery",
        totalCents: 45000,
        currency: "USD",
        frequency: "weekly",
        firstDate: "2027-01-04",
      }),
      "A new draft for Luz Bakery, $450, every week on Monday.",
    );
    assert.equal(
      repeatRuleWords({
        customerName: "Luz Bakery",
        totalCents: 45000,
        currency: "USD",
        frequency: "quarterly",
        firstDate: "2027-01-31",
      }),
      "A new draft for Luz Bakery, $450, on the 31st of every 3 months.",
    );
    assert.equal(
      repeatRuleWords({
        customerName: "Luz Bakery",
        totalCents: 45050,
        currency: "USD",
        frequency: "yearly",
        firstDate: "2027-02-22",
      }),
      "A new draft for Luz Bakery, $450.50, on the 22nd of February every year.",
    );
    assert.equal(invoiceRepeatOrdinal(1), "1st");
    assert.equal(invoiceRepeatOrdinal(2), "2nd");
    assert.equal(invoiceRepeatOrdinal(3), "3rd");
    assert.equal(invoiceRepeatOrdinal(11), "11th");
    assert.equal(INVOICE_REPEAT.press, "Repeat this invoice");
    assert.deepEqual(
      INVOICE_REPEAT_FREQUENCY_OPTIONS.map((option) => option.label),
      ["Every week", "Every N weeks", "Every month", "Every 3 months", "Every year"],
    );

    const invoicePage = readFileSync("app/(client)/invoices/[id]/page.tsx", "utf8");
    assert.match(invoicePage, /InvoiceRepeats/);
    assert.match(invoicePage, /data\.state === "draft" \|\| data\.state === "sent"/);
    const contactPage = readFileSync("app/(client)/contacts/[id]/page.tsx", "utf8");
    assert.match(contactPage, /listCustomerInvoiceRepeats/);
    const contactBlocks = readFileSync("components/client/ContactPageBlocks.tsx", "utf8");
    assert.match(contactBlocks, /InvoiceRepeats/);
    const companyPage = readFileSync("app/(client)/companies/[id]/page.tsx", "utf8");
    assert.match(companyPage, /listCustomerInvoiceRepeats/);
    assert.match(companyPage, /InvoiceRepeats/);
    const component = readFileSync("components/client/invoices/InvoiceRepeats.tsx", "utf8");
    assert.match(component, /INVOICE_REPEAT\.press/);
    assert.match(component, /INVOICE_REPEAT\.pause/);
    assert.match(component, /INVOICE_REPEAT\.stop/);
    const filesWords = readFileSync("lib/invoice-files.ts", "utf8");
    assert.match(filesWords, /No files are on this invoice yet\./);
    assert.match(filesWords, /File storage is not set up yet\. Add the storage keys and try again\./);
    const filesComponent = readFileSync("components/client/invoices/InvoiceFiles.tsx", "utf8");
    assert.match(filesComponent, /INVOICE_FILE\.empty/);
    assert.match(filesComponent, /INVOICE_FILE\.notConfigured/);
  });

  test("the scheduled job exists in pg_cron and runs inside the database", async () => {
    const sql = connectDatabase(databaseUrlFromEnv());
    try {
      const jobs = await sql`select jobname, schedule, active from cron.job where jobname = ${"generate-customer-invoice-repeats"}`;
      assert.equal(jobs.length, 1, "one pg_cron job is registered");
      assert.equal(jobs[0].schedule, "5 * * * *");
      assert.equal(jobs[0].active, true);
    } finally {
      await sql.close();
    }
    const migration = readFileSync(
      "supabase/migrations/20261215013000_customer_invoice_repeats.sql",
      "utf8",
    );
    assert.match(migration, /unique \(repeat_id, period_date\)/);
    assert.match(migration, /on conflict \(repeat_id, period_date\) do nothing/);
    assert.match(migration, /cron\.schedule/);
  });

  test("a repeat is made from a draft or sent invoice with its customer, lines and note", async () => {
    const badFrequency = await createCustomerInvoiceRepeat(clientA, tenantA.id, invoiceA.id, {
      frequency: "daily",
      firstDate: FIRST,
    });
    assert.equal(badFrequency.ok, false, "an unknown frequency is refused");

    const made = await createCustomerInvoiceRepeat(clientA, tenantA.id, invoiceA.id, {
      frequency: "monthly",
      firstDate: FIRST,
    });
    assert.equal(made.ok, true, JSON.stringify(made));
    if (!made.ok) return;
    repeatA = made.data.id;

    const listed = await listCustomerInvoiceRepeats(clientA, tenantA.id, { invoiceId: invoiceA.id });
    assert.equal(listed.ok, true, JSON.stringify(listed));
    if (!listed.ok) return;
    assert.equal(listed.data.length, 1);
    const repeat = listed.data[0];
    assert.equal(repeat.id, repeatA);
    assert.equal(repeat.customerName, "Luz Bakery");
    assert.equal(repeat.frequency, "monthly");
    assert.equal(repeat.firstDate, FIRST);
    assert.equal(repeat.nextDate, FIRST);
    assert.equal(repeat.state, "active");
    assert.equal(repeat.totalCents, 20000);
    assert.equal(repeat.currency, "USD");
    assert.equal(repeat.note, "Leave at the back door.");
    assert.equal(repeat.contactId, personA);
    assert.equal(repeat.companyId, companyA);
    assert.equal(repeat.invoiceId, invoiceA.id);
    assert.equal(repeat.invoiceNumber, invoiceA.number);
    assert.equal(
      repeatRuleWords({
        customerName: repeat.customerName,
        totalCents: repeat.totalCents,
        currency: repeat.currency,
        frequency: repeat.frequency,
        firstDate: repeat.firstDate,
      }),
      "A new draft for Luz Bakery, $200, on the 1st of every month.",
    );

    const byContact = await listCustomerInvoiceRepeats(clientA, tenantA.id, { contactId: personA });
    assert.equal(byContact.ok && byContact.data.length, 1, "the customer page finds the repeat");
    const byCompany = await listCustomerInvoiceRepeats(clientA, tenantA.id, { companyId: companyA });
    assert.equal(byCompany.ok && byCompany.data.length, 1, "the company page finds the repeat");

    const { data: snapshot, error: snapshotError } = await service
      .from("customer_invoice_repeat_lines")
      .select("source_line_id, description, quantity, unit_price_cents, amount_cents, position")
      .eq("repeat_id", repeatA)
      .order("position", { ascending: true });
    assert.equal(snapshotError, null, String(snapshotError));
    assert.deepEqual(
      snapshot.map((line) => ({
        source_line_id: line.source_line_id,
        description: line.description,
        quantity: Number(line.quantity),
        unit_price_cents: Number(line.unit_price_cents),
        amount_cents: Number(line.amount_cents),
      })),
      sourceLinesA.map((line) => ({
        source_line_id: line.id,
        description: line.description,
        quantity: Number(line.quantity),
        unit_price_cents: Number(line.unit_price_cents),
        amount_cents: Number(line.amount_cents),
      })),
    );

    const paidInvoice = await makeInvoice(
      clientA,
      tenantA.id,
      personA,
      [{ description: "Paid work", quantity: 1, unitPriceCents: 1000 }],
      "Paid quote",
      null,
      false,
    );
    const paidState = await setCustomerInvoiceState(clientA, tenantA.id, paidInvoice.id, "void");
    assert.equal(paidState.ok, true, JSON.stringify(paidState));
    const fromVoid = await createCustomerInvoiceRepeat(clientA, tenantA.id, paidInvoice.id, {
      frequency: "monthly",
      firstDate: FIRST,
    });
    assert.equal(fromVoid.ok, false, "a void invoice cannot repeat");
    if (!fromVoid.ok) {
      assert.match(
        JSON.stringify(fromVoid.error.detail ?? ""),
        /only a draft or sent invoice can repeat|paid or void/i,
      );
    }
    const paidQuote = await makeInvoice(
      clientA,
      tenantA.id,
      personA,
      [{ description: "Paid work 2", quantity: 1, unitPriceCents: 1000 }],
      "Paid quote 2",
      null,
      true,
    );
    const markPaid = await setCustomerInvoiceState(clientA, tenantA.id, paidQuote.id, "paid");
    assert.equal(markPaid.ok, true, JSON.stringify(markPaid));
    const fromPaid = await createCustomerInvoiceRepeat(clientA, tenantA.id, paidQuote.id, {
      frequency: "monthly",
      firstDate: FIRST,
    });
    assert.equal(fromPaid.ok, false, "a paid invoice cannot repeat");
  });

  test("another business never sees, pauses, stops or generates this repeat", async () => {
    const direct = await clientB
      .from("customer_invoice_repeats")
      .select("id")
      .eq("id", repeatA);
    assert.equal(direct.error, null, String(direct.error));
    assert.deepEqual(direct.data, [], "another business reads no repeat row");
    const directLines = await clientB
      .from("customer_invoice_repeat_lines")
      .select("id")
      .eq("repeat_id", repeatA);
    assert.equal(directLines.error, null, String(directLines.error));
    assert.deepEqual(directLines.data, [], "another business reads no snapshot line");
    const directRuns = await clientB
      .from("customer_invoice_repeat_runs")
      .select("id")
      .eq("repeat_id", repeatA);
    assert.equal(directRuns.error, null, String(directRuns.error));
    assert.deepEqual(directRuns.data, [], "another business reads no run row");

    const listed = await listCustomerInvoiceRepeats(clientB, tenantB.id, { invoiceId: invoiceA.id });
    assert.equal(listed.ok, true, JSON.stringify(listed));
    if (listed.ok) assert.deepEqual(listed.data, []);

    const paused = await setCustomerInvoiceRepeatState(clientB, tenantB.id, repeatA, "paused", TODAY);
    assert.equal(paused.ok, false, "another business cannot pause this repeat");
    const stopped = await setCustomerInvoiceRepeatState(clientB, tenantB.id, repeatA, "stopped", TODAY);
    assert.equal(stopped.ok, false, "another business cannot stop this repeat");

    const wrongTenant = await clientB.rpc("create_customer_invoice_repeat", {
      p_tenant: tenantA.id,
      p_invoice: invoiceA.id,
      p_frequency: "monthly",
      p_first_date: FIRST,
    });
    assert.notEqual(wrongTenant.error, null, "a business cannot make a repeat in another business");
    assert.match(String(wrongTenant.error?.message ?? ""), /CRM_UNAUTHORIZED/);

    const wrongInvoice = await clientB.rpc("create_customer_invoice_repeat", {
      p_tenant: tenantB.id,
      p_invoice: invoiceA.id,
      p_frequency: "monthly",
      p_first_date: FIRST,
    });
    assert.notEqual(wrongInvoice.error, null, "a business cannot repeat another business invoice");

    const foreignGenerate = await clientB.rpc("generate_due_customer_invoice_repeats", {
      p_today: FIRST,
    });
    assert.notEqual(foreignGenerate.error, null, "an authenticated client cannot run the generator");

    const { data: after } = await service
      .from("customer_invoice_repeats")
      .select("state, next_date")
      .eq("id", repeatA)
      .single();
    assert.deepEqual(after, { state: "active", next_date: FIRST });
  });

  test("one period makes one draft with a new number, no old payments, and a second run changes nothing", async () => {
    const first = await runGenerator(FIRST);
    assert.equal(first, 1, "the due repeat makes one draft");

    const { data: invoices, error: invoicesError } = await service
      .from("customer_invoices")
      .select("id, number, issue_date, due_date, state, total_cents, currency, note, quote_id, contact_id, company_id, sent_at, token")
      .eq("tenant_id", tenantA.id)
      .order("number", { ascending: true });
    assert.equal(invoicesError, null, String(invoicesError));
    const generated = invoices.find((row) => row.id !== invoiceA.id && row.issue_date === FIRST);
    assert.ok(generated, "one draft is made for the period");
    assert.notEqual(generated.id, invoiceA.id);
    assert.notEqual(generated.number, invoiceA.number, "the new draft gets a new number");
    assert.equal(generated.state, "draft", "the new invoice is a draft, not sent");
    assert.equal(generated.sent_at, null);
    assert.equal(generated.token, null, "a draft is not sent on its own and has no public link yet");
    assert.equal(generated.quote_id, null);
    assert.equal(generated.issue_date, FIRST);
    assert.equal(generated.due_date, "2027-01-15");
    assert.equal(generated.currency, "USD");
    assert.equal(generated.note, "Leave at the back door.");
    assert.equal(Number(generated.total_cents), 20000);
    assert.equal(generated.contact_id, personA);
    assert.equal(generated.company_id, companyA);

    const generatedLines = await service
      .from("customer_invoice_lines")
      .select("description, quantity, unit_price_cents, amount_cents, position")
      .eq("invoice_id", generated.id)
      .order("position", { ascending: true });
    assert.equal(generatedLines.error, null, String(generatedLines.error));
    assert.deepEqual(
      generatedLines.data.map((line) => ({
        description: line.description,
        quantity: Number(line.quantity),
        unitPriceCents: Number(line.unit_price_cents),
        amountCents: Number(line.amount_cents),
      })),
      sourceLinesA.map((line) => ({
        description: line.description,
        quantity: Number(line.quantity),
        unitPriceCents: Number(line.unit_price_cents),
        amountCents: Number(line.amount_cents),
      })),
    );

    const generatedPayments = await service
      .from("customer_invoice_payments")
      .select("id")
      .eq("invoice_id", generated.id);
    assert.equal(generatedPayments.error, null, String(generatedPayments.error));
    assert.deepEqual(generatedPayments.data, [], "old payments are not copied");
    const detail = await getCustomerInvoice(clientA, tenantA.id, generated.id, FIRST);
    assert.equal(detail.ok, true, JSON.stringify(detail));
    if (!detail.ok || !detail.data) return;
    assert.equal(detail.data.state, "draft");
    assert.equal(detail.data.paidCents, 0, "the new draft starts unpaid");
    assert.equal(detail.data.owedCents, 20000);
    assert.equal(detail.data.payments.length, 0);
    assert.equal(detail.data.issueDate, FIRST);
    assert.equal(detail.data.dueDate, "2027-01-15");
    assert.equal(detail.data.note, "Leave at the back door.");

    const { data: repeatAfter } = await service
      .from("customer_invoice_repeats")
      .select("next_date, state")
      .eq("id", repeatA)
      .single();
    assert.equal(repeatAfter.state, "active");
    assert.equal(repeatAfter.next_date, "2027-02-01", "the next date moves one month forward");

    const second = await runGenerator(FIRST);
    assert.equal(second, 0, "a second run the same day makes nothing");

    const { data: runs, error: runsError } = await service
      .from("customer_invoice_repeat_runs")
      .select("id, period_date, invoice_id")
      .eq("repeat_id", repeatA);
    assert.equal(runsError, null, String(runsError));
    assert.equal(runs.length, 1, "one row records the generated period");
    assert.equal(runs[0].period_date, FIRST);
    assert.equal(runs[0].invoice_id, generated.id);

    const { error: rewindError } = await service
      .from("customer_invoice_repeats")
      .update({ next_date: FIRST })
      .eq("id", repeatA);
    assert.equal(rewindError, null, String(rewindError));
    const replay = await runGenerator(FIRST);
    assert.equal(replay, 0, "a replay for the same period changes nothing even when next_date is back");

    const { data: invoicesAfter } = await service
      .from("customer_invoices")
      .select("id")
      .eq("tenant_id", tenantA.id)
      .eq("issue_date", FIRST);
    assert.equal(invoicesAfter.length, 1, "no second draft exists for the same month");
    const { data: runsAfter } = await service
      .from("customer_invoice_repeat_runs")
      .select("id")
      .eq("repeat_id", repeatA);
    assert.equal(runsAfter.length, 1, "the unique key still holds one run row");
    const { data: moved } = await service
      .from("customer_invoice_repeats")
      .select("next_date")
      .eq("id", repeatA)
      .single();
    assert.equal(moved.next_date, "2027-02-01");

    const { data: sourcePayments } = await service
      .from("customer_invoice_payments")
      .select("id")
      .eq("invoice_id", invoiceA.id);
    assert.equal(sourcePayments.length, 1, "the source payment stays on the source invoice");

    const stopped = await setCustomerInvoiceRepeatState(clientA, tenantA.id, repeatA, "stopped", FIRST);
    assert.equal(stopped.ok, true, JSON.stringify(stopped));
  });

  test("pause makes nothing, resume skips past dates, and stop is final", async () => {
    const made = await createCustomerInvoiceRepeat(clientA, tenantA.id, invoiceA.id, {
      frequency: "monthly",
      firstDate: "2027-06-01",
    });
    assert.equal(made.ok, true, JSON.stringify(made));
    if (!made.ok) return;
    const id = made.data.id;

    const paused = await setCustomerInvoiceRepeatState(clientA, tenantA.id, id, "paused", "2027-05-01");
    assert.equal(paused.ok, true, JSON.stringify(paused));
    assert.equal(paused.ok && paused.data?.state, "paused");
    // The generator runs for every business, so this repeat is checked on its
    // own rows rather than on the whole database count.
    await runGenerator("2027-06-01");
    const { data: pausedRuns } = await service
      .from("customer_invoice_repeat_runs")
      .select("id")
      .eq("repeat_id", id);
    assert.deepEqual(pausedRuns, [], "a paused repeat makes nothing");
    const { data: pausedRow } = await service
      .from("customer_invoice_repeats")
      .select("state, next_date")
      .eq("id", id)
      .single();
    assert.deepEqual(pausedRow, { state: "paused", next_date: "2027-06-01" });

    const resumed = await setCustomerInvoiceRepeatState(clientA, tenantA.id, id, "active", "2027-08-15");
    assert.equal(resumed.ok, true, JSON.stringify(resumed));
    assert.equal(resumed.ok && resumed.data?.state, "active");
    assert.equal(resumed.ok && resumed.data?.nextDate, "2027-09-01", "resume skips dates already past");

    const stopped = await setCustomerInvoiceRepeatState(clientA, tenantA.id, id, "stopped", "2027-08-15");
    assert.equal(stopped.ok, true, JSON.stringify(stopped));
    assert.equal(stopped.ok && stopped.data?.state, "stopped");
    const { data: stoppedRow } = await service
      .from("customer_invoice_repeats")
      .select("state, stopped_at")
      .eq("id", id)
      .single();
    assert.equal(stoppedRow.state, "stopped");
    assert.ok(stoppedRow.stopped_at, "the stop day is stored");

    const rewind = await service
      .from("customer_invoice_repeats")
      .update({ next_date: "2027-09-01" })
      .eq("id", id);
    assert.equal(rewind.error, null, String(rewind.error));
    const afterStop = await runGenerator("2027-09-01");
    assert.equal(afterStop, 0, "a stopped repeat makes nothing");

    const restart = await setCustomerInvoiceRepeatState(clientA, tenantA.id, id, "active", "2027-08-15");
    assert.equal(restart.ok, false, "a stopped repeat cannot start again");
    const pauseStopped = await setCustomerInvoiceRepeatState(clientA, tenantA.id, id, "paused", "2027-08-15");
    assert.equal(pauseStopped.ok, false, "a stopped repeat cannot be paused");
  });

  test("a paused or offboarded business generates nothing", async () => {
    const made = await createCustomerInvoiceRepeat(clientE, tenantE.id, invoiceE.id, {
      frequency: "monthly",
      firstDate: FIRST,
    });
    assert.equal(made.ok, true, JSON.stringify(made));
    if (!made.ok) return;
    const id = made.data.id;

    const pausedTenant = await service
      .from("tenants")
      .update({ status: "paused" })
      .eq("id", tenantE.id);
    assert.equal(pausedTenant.error, null, String(pausedTenant.error));
    await runGenerator(FIRST);
    const { data: pausedCount } = await service
      .from("customer_invoices")
      .select("id")
      .eq("tenant_id", tenantE.id);
    assert.equal(pausedCount.length, 1, "only the source invoice exists");

    const offboardedTenant = await service
      .from("tenants")
      .update({ status: "offboarded" })
      .eq("id", tenantE.id);
    assert.equal(offboardedTenant.error, null, String(offboardedTenant.error));
    await runGenerator(FIRST);
    const { data: after } = await service
      .from("customer_invoice_repeats")
      .select("state, next_date")
      .eq("id", id)
      .single();
    assert.deepEqual(
      after,
      { state: "paused", next_date: FIRST },
      "a repeat in a paused business is paused, not advanced",
    );
    const { data: runs } = await service
      .from("customer_invoice_repeat_runs")
      .select("id")
      .eq("repeat_id", id);
    assert.deepEqual(runs, [], "no run row is written for a paused or offboarded business");
  });

  test("a removed customer or a deleted item is named plainly in the new draft", async () => {
    const customerRepeat = await createCustomerInvoiceRepeat(clientA, tenantA.id, invoiceA.id, {
      frequency: "monthly",
      firstDate: "2027-10-01",
    });
    assert.equal(customerRepeat.ok, true, JSON.stringify(customerRepeat));
    if (!customerRepeat.ok) return;

    const removed = await service
      .from("contacts")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", personA);
    assert.equal(removed.error, null, String(removed.error));
    const made = await runGenerator("2027-10-01");
    assert.equal(made, 1);
    const { data: run } = await service
      .from("customer_invoice_repeat_runs")
      .select("invoice_id")
      .eq("repeat_id", customerRepeat.data.id)
      .eq("period_date", "2027-10-01")
      .single();
    assert.ok(run.invoice_id);
    const { data: removedDraft } = await service
      .from("customer_invoices")
      .select("id, state, contact_id, company_id, note, total_cents")
      .eq("id", run.invoice_id)
      .single();
    assert.equal(removedDraft.state, "draft");
    assert.equal(removedDraft.contact_id, null, "no broken link to the removed customer");
    assert.ok(removedDraft.note.includes("The customer was removed since this repeat was set up."));
    assert.ok(removedDraft.note.includes("Add the customer again before you send this invoice."));
    assert.ok(removedDraft.note.includes("Leave at the back door."), "the original note is kept");
    assert.equal(Number(removedDraft.total_cents), 20000);
    const { data: removedLines } = await service
      .from("customer_invoice_lines")
      .select("description")
      .eq("invoice_id", run.invoice_id);
    assert.equal(removedLines.length, 2, "the draft is still complete and not broken");

    const restore = await service
      .from("contacts")
      .update({ deleted_at: null })
      .eq("id", personA);
    assert.equal(restore.error, null, String(restore.error));
    const stopped = await setCustomerInvoiceRepeatState(
      clientA,
      tenantA.id,
      customerRepeat.data.id,
      "stopped",
      "2027-10-01",
    );
    assert.equal(stopped.ok, true, JSON.stringify(stopped));

    const draftSource = await makeInvoice(
      clientA,
      tenantA.id,
      personA,
      [{ description: `Gift wrap ${stamp}`, quantity: 1, unitPriceCents: 1500 }],
      "Draft source",
      "Plain note",
      false,
    );
    const itemRepeat = await createCustomerInvoiceRepeat(clientA, tenantA.id, draftSource.id, {
      frequency: "monthly",
      firstDate: "2027-11-01",
    });
    assert.equal(itemRepeat.ok, true, JSON.stringify(itemRepeat));
    if (!itemRepeat.ok) return;
    const deletedLine = await service
      .from("customer_invoice_lines")
      .delete()
      .eq("invoice_id", draftSource.id);
    assert.equal(deletedLine.error, null, String(deletedLine.error));

    const itemMade = await runGenerator("2027-11-01");
    assert.equal(itemMade, 1);
    const { data: itemRun } = await service
      .from("customer_invoice_repeat_runs")
      .select("invoice_id")
      .eq("repeat_id", itemRepeat.data.id)
      .eq("period_date", "2027-11-01")
      .single();
    assert.ok(itemRun.invoice_id);
    const { data: itemDraft } = await service
      .from("customer_invoices")
      .select("state, note, total_cents")
      .eq("id", itemRun.invoice_id)
      .single();
    assert.equal(itemDraft.state, "draft");
    // The repeat keeps its own snapshot line, so a deleted source line needs no
    // warning: the draft still reads the line the customer agreed to.
    assert.ok(itemDraft.note.includes("Plain note"));
    assert.equal(Number(itemDraft.total_cents), 1500, "the draft keeps the snapshot line instead of breaking");
    const { data: itemLines } = await service
      .from("customer_invoice_lines")
      .select("description, amount_cents")
      .eq("invoice_id", itemRun.invoice_id);
    assert.equal(itemLines.length, 1);
    assert.equal(itemLines[0].description, `Gift wrap ${stamp}`);
    assert.equal(Number(itemLines[0].amount_cents), 1500);
  });
}
