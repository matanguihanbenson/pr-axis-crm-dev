import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP reports test: Supabase environment is not set.");
} else {
  const { getReports, moneyReportLine, rangeDates, reportRange, REPORT_EMPTY } = await import(
    "@/lib/db/reports"
  );
  const { listCustomerInvoices } = await import("@/lib/db/customer-invoices");
  const { REPORT_INCOME, incomeOthersWords, incomeShareWords } = await import("@/lib/report-income");
  const { quoteWaitingWords, quoteWinWords, REPORT_QUOTE_WIN } = await import(
    "@/lib/report-quotes"
  );
  const { keptCents, keptCompareWords, overspentWords, REPORT_KEPT } = await import(
    "@/lib/report-kept"
  );
  const { otherCurrencyWords } = await import("@/lib/report-income");
  const { countedMoney, moneyByMonth } = await import("@/lib/db/money-received");
  const { listArchivedDeals } = await import("@/lib/db/opportunity-archive");
  const { getVisitsPage } = await import("@/lib/db/visits");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const TODAY = "2026-12-14";
  const TIME_ZONE = "Asia/Manila";
  const stamp = Date.now();
  const tenants = [];
  const users = [];
  const contactPhones = [];
  const invoiceSequence = new Map();

  let tenantA;
  let tenantB;
  let tenantC;
  let tenantD;
  let clientA;
  let clientB;
  let clientC;
  let clientD;
  let stagesA;
  let topCompanyA;
  let visitContactA;
  let otherContactB;

  async function makeTenant(label, timezone = TIME_ZONE) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Reports QA ${label} ${stamp}`,
        slug: `reports-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        currency_code: "USD",
        timezone,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function makeUser(tenantId, label) {
    const email = `reports-${label}-${stamp}@example.com`;
    const password = `Reports-${stamp}`;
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

  async function stages(tenantId) {
    const { data: pipeline, error } = await service
      .from("pipelines")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("is_default", true)
      .single();
    assert.equal(error, null, String(error));
    const { data: rows, error: stageError } = await service
      .from("pipeline_stages")
      .select("id, is_won, is_lost, position")
      .eq("pipeline_id", pipeline.id)
      .order("position");
    assert.equal(stageError, null, String(stageError));
    const won = rows.find((row) => row.is_won);
    const lost = rows.find((row) => row.is_lost);
    const open = rows.find((row) => !row.is_won && !row.is_lost);
    assert.ok(won && lost && open, "the default pipeline has an open, a won and a lost stage");
    return { pipelineId: pipeline.id, open: open.id, won: won.id, lost: lost.id };
  }

  async function makeContact(tenantId, name, createdAt = "2026-11-01T09:00:00Z") {
    const phone = `+1668${String(stamp).slice(-6)}${String(contactPhones.length).padStart(2, "0")}`;
    contactPhones.push(phone);
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name,
        phone,
        source: "manual",
        lifecycle: "lead",
        created_at: createdAt,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeService(tenantId, name, priceCents) {
    const { data, error } = await service
      .from("services")
      .insert({ tenant_id: tenantId, name, price_cents: priceCents, length_minutes: 60 })
      .select("id, price_cents")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeAppointment(tenantId, contactId, options) {
    const {
      startsAt,
      bookingDate,
      createdAt = startsAt,
      status = "completed",
      serviceId = null,
      isTest = false,
      deletedAt = null,
    } = options;
    const { data, error } = await service
      .from("appointments")
      .insert({
        tenant_id: tenantId,
        contact_id: contactId,
        title: `Visit ${stamp} ${status}`,
        starts_at: startsAt,
        created_at: createdAt,
        ends_at: new Date(new Date(startsAt).getTime() + 3600_000).toISOString(),
        booking_date: bookingDate ?? startsAt.slice(0, 10),
        status,
        is_test: isTest,
        deleted_at: deletedAt,
        service_id: serviceId,
        meeting_method: { id: "in_person", label: "In person", details: "" },
      })
      .select("id, price_cents")
      .single();
    assert.equal(error, null, String(error));
    return data;
  }

  async function makeInvoice(tenantId, label, options) {
    const sequence = (invoiceSequence.get(tenantId) ?? 0) + 1;
    invoiceSequence.set(tenantId, sequence);
    const { totalCents, dueDate, state = "sent", contactId = null, companyId = null } = options;
    const { data, error } = await service
      .from("customer_invoices")
      .insert({
        tenant_id: tenantId,
        contact_id: contactId,
        company_id: companyId,
        number: `INV-${label}-${stamp}-${sequence}`,
        issue_date: "2026-11-01",
        due_date: dueDate,
        currency: "USD",
        state,
        total_cents: totalCents,
        sent_at: state === "sent" || state === "paid" ? "2026-11-01T00:00:00Z" : null,
        paid_at: state === "paid" ? "2026-11-10T00:00:00Z" : null,
        voided_at: state === "void" ? "2026-11-05T00:00:00Z" : null,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeQuote(tenantId, label, options) {
    const { status, sentAt, decidedAt, contactId = null, lines } = options;
    const { data, error } = await service
      .from("quotes")
      .insert({
        tenant_id: tenantId,
        contact_id: contactId,
        number: `Q-${label}-${stamp}`,
        title: `Quote ${label} ${stamp}`,
        status,
        sent_at: sentAt,
        decided_at: decidedAt ?? null,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    const inserted = await service.from("quote_lines").insert(
      lines.map(([description, quantity, unitPriceCents], index) => ({
        quote_id: data.id,
        description,
        quantity,
        unit_price_cents: unitPriceCents,
        position: index,
      })),
    );
    assert.equal(inserted.error, null, String(inserted.error));
    return data.id;
  }

  async function makePayment(tenantId, invoiceId, amountCents, paidOn) {
    const { error } = await service.from("customer_invoice_payments").insert({
      tenant_id: tenantId,
      invoice_id: invoiceId,
      amount_cents: amountCents,
      paid_on: paidOn,
      method: "cash",
    });
    assert.equal(error, null, String(error));
  }

  async function makeOpenDeal(tenantId, ids, contactId, options) {
    const { value, createdAt, archivedAt = null } = options;
    const { data, error } = await service
      .from("opportunities")
      .insert({
        tenant_id: tenantId,
        pipeline_id: ids.pipelineId,
        stage_id: ids.open,
        contact_id: contactId,
        title: `Open deal ${stamp} ${value}`,
        next_action: "Call back",
        value_amount: value,
        value_currency_code: "USD",
        created_at: createdAt,
        archived_at: archivedAt,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeClosedDeal(tenantId, ids, options) {
    const { value, createdAt, archivedAt, lifecycle } = options;
    const contactId = await makeContact(tenantId, `Deal person ${stamp} ${value} ${lifecycle}`, createdAt);

    if (lifecycle === "won") {
      const marked = await service
        .from("contacts")
        .update({ lifecycle: "won", won_at: archivedAt })
        .eq("id", contactId);
      assert.equal(marked.error, null, String(marked.error));
    } else if (lifecycle === "lost") {
      const marked = await service
        .from("contacts")
        .update({ lifecycle: "lost", lost_at: archivedAt, lost_reason: "Price" })
        .eq("id", contactId);
      assert.equal(marked.error, null, String(marked.error));
    } else if (lifecycle === "later") {
      const marked = await service
        .from("contacts")
        .update({ lifecycle: "later", later_until: "2027-01-10" })
        .eq("id", contactId);
      assert.equal(marked.error, null, String(marked.error));
    }

    const { data, error } = await service
      .from("opportunities")
      .insert({
        tenant_id: tenantId,
        pipeline_id: ids.pipelineId,
        stage_id: ids.open,
        contact_id: contactId,
        title: `Closed deal ${stamp} ${value} ${lifecycle}`,
        next_action: "Call back",
        value_amount: value,
        value_currency_code: "USD",
        created_at: createdAt,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));

    const removed = await service.from("opportunities").delete().eq("id", data.id);
    assert.equal(removed.error, null, String(removed.error));

    const dated = await service
      .from("opportunity_archive")
      .update({ archived_at: archivedAt })
      .eq("opportunity_id", data.id)
      .select("id, contact_lifecycle");
    assert.equal(dated.error, null, String(dated.error));
    assert.equal(dated.data.length, 1, "the delete wrote one archive row");
    assert.equal(dated.data[0].contact_lifecycle, lifecycle);
    return data.id;
  }

  let visitsA;
  let invoiceA1;
  let invoiceA2;

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    tenantC = await makeTenant("c");

    clientA = await makeUser(tenantA, "a");
    clientB = await makeUser(tenantB, "b");
    clientC = await makeUser(tenantC, "c");

    stagesA = await stages(tenantA);
    const idsB = await stages(tenantB);

    visitContactA = await makeContact(tenantA, "Visit Person A");
    const company = await service
      .from("companies")
      .insert({ tenant_id: tenantA, name: "Top Client Co" })
      .select("id")
      .single();
    assert.equal(company.error, null, String(company.error));
    topCompanyA = company.data.id;
    const serviceA = await makeService(tenantA, "Service A", 5000);
    const serviceB = await makeService(tenantA, "Service B", 7000);
    const serviceC = await makeService(tenantA, "Service C", 3000);
    const serviceD = await makeService(tenantA, "Service D", 1000);

    const v1 = await makeAppointment(tenantA, visitContactA, {
      startsAt: "2026-12-02T03:00:00Z",
      serviceId: serviceA,
    });
    const v2 = await makeAppointment(tenantA, visitContactA, {
      startsAt: "2026-12-03T03:00:00Z",
      serviceId: serviceA,
    });
    const v3 = await makeAppointment(tenantA, visitContactA, {
      startsAt: "2026-12-04T03:00:00Z",
      serviceId: serviceB,
    });
    const v4 = await makeAppointment(tenantA, visitContactA, {
      startsAt: "2026-12-05T03:00:00Z",
      serviceId: serviceC,
    });
    const v5 = await makeAppointment(tenantA, visitContactA, {
      startsAt: "2026-12-06T03:00:00Z",
      serviceId: serviceD,
    });
    await makeAppointment(tenantA, visitContactA, {
      startsAt: "2026-11-30T16:30:00Z",
      bookingDate: "2026-12-01",
      serviceId: serviceB,
    });
    await makeAppointment(tenantA, visitContactA, {
      startsAt: "2026-11-30T15:30:00Z",
      bookingDate: "2026-11-30",
      serviceId: serviceA,
    });

    await makeAppointment(tenantA, visitContactA, {
      startsAt: "2026-12-08T03:00:00Z",
      status: "cancelled",
      serviceId: serviceA,
    });
    await makeAppointment(tenantA, visitContactA, {
      startsAt: "2026-12-09T03:00:00Z",
      status: "confirmed",
      serviceId: serviceA,
    });
    await makeAppointment(tenantA, visitContactA, {
      startsAt: "2026-12-10T03:00:00Z",
      status: "no_show",
      serviceId: serviceA,
    });
    await makeAppointment(tenantA, visitContactA, {
      startsAt: "2026-12-11T03:00:00Z",
      serviceId: serviceA,
      isTest: true,
    });
    await makeAppointment(tenantA, visitContactA, {
      startsAt: "2026-12-12T03:00:00Z",
      serviceId: serviceA,
      deletedAt: "2026-12-13T00:00:00Z",
    });

    assert.equal(v1.price_cents, 5000, "the first visit saves the service price of its day");

    const repricedA = await service.from("services").update({ price_cents: 9999 }).eq("id", serviceA);
    assert.equal(repricedA.error, null, String(repricedA.error));
    const repricedB = await service.from("services").update({ price_cents: 1 }).eq("id", serviceB);
    assert.equal(repricedB.error, null, String(repricedB.error));

    const v6 = await makeAppointment(tenantA, visitContactA, {
      startsAt: "2026-12-07T03:00:00Z",
      serviceId: serviceA,
    });
    assert.equal(v6.price_cents, 9999, "a later visit saves the newer service price");
    visitsA = { v1, v2, v3, v4, v5, v6 };

    invoiceA1 = await makeInvoice(tenantA, "A", {
      totalCents: 10000,
      dueDate: "2026-12-20",
      contactId: visitContactA,
    });
    await makePayment(tenantA, invoiceA1, 3000, "2026-12-02");
    await makePayment(tenantA, invoiceA1, 2000, "2026-11-15");

    invoiceA2 = await makeInvoice(tenantA, "A", {
      totalCents: 8000,
      dueDate: "2026-12-05",
      contactId: visitContactA,
    });
    await makePayment(tenantA, invoiceA2, 1500, "2026-12-10");

    await makeInvoice(tenantA, "A", { totalCents: 2000, dueDate: "2026-12-14" });

    const invoiceA4 = await makeInvoice(tenantA, "A", {
      totalCents: 5000,
      dueDate: "2026-12-18",
      companyId: topCompanyA,
    });
    await makePayment(tenantA, invoiceA4, 5000, "2026-12-12");

    await makeInvoice(tenantA, "A", { totalCents: 9000, dueDate: "2026-12-20", state: "draft" });
    await makeInvoice(tenantA, "A", { totalCents: 4000, dueDate: "2026-12-20", state: "paid" });
    await makeInvoice(tenantA, "A", { totalCents: 6000, dueDate: "2026-12-20", state: "void" });
    await makeInvoice(tenantA, "A", { totalCents: 3000, dueDate: "2026-11-30" });

    await makeClosedDeal(tenantA, stagesA, {
      value: 5000,
      createdAt: "2026-11-10T00:00:00Z",
      archivedAt: "2026-12-03T10:00:00Z",
      lifecycle: "won",
    });
    await makeClosedDeal(tenantA, stagesA, {
      value: 7400,
      createdAt: "2026-11-12T00:00:00Z",
      archivedAt: "2026-12-09T10:00:00Z",
      lifecycle: "won",
    });
    await makeClosedDeal(tenantA, stagesA, {
      value: 9100,
      createdAt: "2026-11-01T00:00:00Z",
      archivedAt: "2026-11-15T10:00:00Z",
      lifecycle: "won",
    });
    await makeClosedDeal(tenantA, stagesA, {
      value: 4000,
      createdAt: "2026-12-20T00:00:00Z",
      archivedAt: "2027-01-05T10:00:00Z",
      lifecycle: "won",
    });
    await makeClosedDeal(tenantA, stagesA, {
      value: 8000,
      createdAt: "2026-11-05T00:00:00Z",
      archivedAt: "2026-12-06T10:00:00Z",
      lifecycle: "lost",
    });
    await makeClosedDeal(tenantA, stagesA, {
      value: 3000,
      createdAt: "2026-11-02T00:00:00Z",
      archivedAt: "2026-11-20T10:00:00Z",
      lifecycle: "lost",
    });
    await makeClosedDeal(tenantA, stagesA, {
      value: 6000,
      createdAt: "2026-11-08T00:00:00Z",
      archivedAt: "2026-12-07T10:00:00Z",
      lifecycle: "later",
    });
    await makeClosedDeal(tenantA, stagesA, {
      value: 500,
      createdAt: "2026-11-09T00:00:00Z",
      archivedAt: "2026-12-08T10:00:00Z",
      lifecycle: "lead",
    });

    await makeOpenDeal(tenantA, stagesA, await makeContact(tenantA, "Open Person 1"), {
      value: 2500,
      createdAt: "2026-11-12T00:00:00Z",
    });
    await makeOpenDeal(tenantA, stagesA, await makeContact(tenantA, "Open Person 2"), {
      value: 1500,
      createdAt: "2026-12-20T00:00:00Z",
    });
    await makeOpenDeal(tenantA, stagesA, await makeContact(tenantA, "Open Person 3"), {
      value: 900,
      createdAt: "2026-11-25T00:00:00Z",
      archivedAt: "2026-12-18T00:00:00Z",
    });
    await makeOpenDeal(tenantA, stagesA, await makeContact(tenantA, "Open Person 4"), {
      value: 1100,
      createdAt: "2026-12-28T00:00:00Z",
      archivedAt: "2027-01-10T00:00:00Z",
    });

    const contactB = await makeContact(tenantB, "Other Business Person", "2026-12-01T09:00:00Z");
    otherContactB = contactB;
    const serviceB2 = await makeService(tenantB, "Other Service", 50000);
    await makeAppointment(tenantB, contactB, {
      startsAt: "2026-12-04T03:00:00Z",
      serviceId: serviceB2,
    });
    const invoiceB = await makeInvoice(tenantB, "B", {
      totalCents: 77777,
      dueDate: "2026-12-20",
      contactId: otherContactB,
    });
    await makePayment(tenantB, invoiceB, 77777, "2026-12-03");
    await makeClosedDeal(tenantB, idsB, {
      value: 99999,
      createdAt: "2026-12-01T00:00:00Z",
      archivedAt: "2026-12-04T10:00:00Z",
      lifecycle: "won",
    });

    tenantD = await makeTenant("d");
    clientD = await makeUser(tenantD, "d");
    const contactD = await makeContact(tenantD, "Money Person D", "2026-12-01T09:00:00Z");

    await makeInvoice(tenantD, "D", {
      totalCents: 1000,
      dueDate: "2026-12-14",
      contactId: contactD,
    });
    await makeInvoice(tenantD, "D", {
      totalCents: 2000,
      dueDate: "2026-12-13",
      contactId: contactD,
    });
    await makeInvoice(tenantD, "D", {
      totalCents: 3000,
      dueDate: "2026-11-14",
      contactId: contactD,
    });
    await makeInvoice(tenantD, "D", {
      totalCents: 4000,
      dueDate: "2026-11-13",
      contactId: contactD,
    });
    const paidD = await makeInvoice(tenantD, "D", {
      totalCents: 5000,
      dueDate: "2026-12-20",
      contactId: contactD,
    });
    await makePayment(tenantD, paidD, 5000, "2026-12-05");

    await makeQuote(tenantD, "D-nov", {
      status: "accepted",
      sentAt: "2026-11-20T04:00:00Z",
      decidedAt: "2026-11-25T04:00:00Z",
      contactId: contactD,
      lines: [["Last month work", 1, 99900]],
    });
    await makeQuote(tenantD, "D-1", {
      status: "accepted",
      sentAt: "2026-12-02T04:00:00Z",
      decidedAt: "2026-12-03T04:00:00Z",
      contactId: contactD,
      lines: [["Design work", 2, 3000]],
    });
    await makeQuote(tenantD, "D-2", {
      status: "accepted",
      sentAt: "2026-12-08T04:00:00Z",
      decidedAt: "2026-12-10T04:00:00Z",
      contactId: contactD,
      lines: [["Build work", 1, 4400]],
    });
    await makeQuote(tenantD, "D-3", {
      status: "sent",
      sentAt: "2026-12-12T04:00:00Z",
      contactId: contactD,
      lines: [["Waiting work", 1, 700]],
    });
    await makeQuote(tenantD, "D-4", {
      status: "declined",
      sentAt: "2026-12-13T04:00:00Z",
      decidedAt: "2026-12-13T06:00:00Z",
      contactId: contactD,
      lines: [["Declined work", 1, 800]],
    });
  }, 60000);

  afterAll(async () => {
    for (const client of [clientA, clientB, clientC, clientD])
      if (client) await client.auth.signOut();
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) {
      await service.from("appointments").delete().eq("tenant_id", id);
      await service.from("services").delete().eq("tenant_id", id);
      await service.from("opportunities").delete().eq("tenant_id", id);
      await service.from("contacts").delete().eq("tenant_id", id);
    }
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  async function reportOf(tenantId, key = "this_month", client = clientA) {
    const result = await getReports(client ?? service, tenantId, {
      key,
      today: TODAY,
      timeZone: TIME_ZONE,
      currency: "USD",
    });
    assert.equal(result.ok, true, JSON.stringify(result));
    return result.data;
  }

  test("range boundaries follow the business calendar", () => {
    const dec = reportRange("this_month", TODAY, TIME_ZONE);
    assert.deepEqual(
      { from: dec.from, to: dec.to, title: dec.title, label: dec.label },
      { from: "2026-12-01", to: "2026-12-31", title: "This month", label: "this month" },
    );
    assert.equal(dec.startIso, "2026-11-30T16:00:00.000Z");
    assert.equal(dec.endIso, "2026-12-31T16:00:00.000Z");
    assert.deepEqual(dec.months.map((month) => month.key), ["2026-12"]);
    assert.equal(rangeDates(dec), "1 December 2026 to 31 December 2026");

    const nov = reportRange("last_month", TODAY, TIME_ZONE);
    assert.deepEqual(
      { from: nov.from, to: nov.to, title: nov.title, label: nov.label },
      { from: "2026-11-01", to: "2026-11-30", title: "Last month", label: "last month" },
    );
    assert.equal(nov.startIso, "2026-10-31T16:00:00.000Z");
    assert.equal(nov.endIso, "2026-11-30T16:00:00.000Z");
    assert.deepEqual(nov.months.map((month) => month.key), ["2026-11"]);

    const quarter = reportRange("this_quarter", TODAY, TIME_ZONE);
    assert.deepEqual({ from: quarter.from, to: quarter.to }, { from: "2026-10-01", to: "2026-12-31" });
    assert.equal(quarter.startIso, "2026-09-30T16:00:00.000Z");
    assert.deepEqual(quarter.months.map((month) => month.key), [
      "2026-10",
      "2026-11",
      "2026-12",
    ]);

    const q1 = reportRange("this_quarter", "2026-01-15", TIME_ZONE);
    assert.deepEqual({ from: q1.from, to: q1.to }, { from: "2026-01-01", to: "2026-03-31" });
    const q2 = reportRange("this_quarter", "2026-04-01", TIME_ZONE);
    assert.deepEqual({ from: q2.from, to: q2.to }, { from: "2026-04-01", to: "2026-06-30" });

    const year = reportRange("this_year", TODAY, TIME_ZONE);
    assert.deepEqual({ from: year.from, to: year.to }, { from: "2026-01-01", to: "2026-12-31" });
    assert.equal(year.startIso, "2025-12-31T16:00:00.000Z");
    assert.equal(year.endIso, "2026-12-31T16:00:00.000Z");
    assert.deepEqual(year.months.map((month) => month.key), [
      "2026-01",
      "2026-02",
      "2026-03",
      "2026-04",
      "2026-05",
      "2026-06",
      "2026-07",
      "2026-08",
      "2026-09",
      "2026-10",
      "2026-11",
      "2026-12",
    ]);

    const januaryLast = reportRange("last_month", "2026-01-10", TIME_ZONE);
    assert.deepEqual(
      { from: januaryLast.from, to: januaryLast.to },
      { from: "2025-12-01", to: "2025-12-31" },
    );
    assert.deepEqual(januaryLast.months.map((month) => month.key), ["2025-12"]);

    const leap = reportRange("this_month", "2024-02-10", "UTC");
    assert.deepEqual({ from: leap.from, to: leap.to }, { from: "2024-02-01", to: "2024-02-29" });
  });

  test("only this business's rows count", async () => {
    const a = await reportOf(tenantA, "this_month", clientA);
    const b = await reportOf(tenantB, "this_month", clientB);
    assert.equal(a.moneyIn.totalCents, 9500);
    assert.equal(b.moneyIn.totalCents, 77777);
    assert.equal(a.deals.wonValueCents, 12400);
    assert.equal(b.deals.wonValueCents, 99999);
    assert.equal(a.visits.bookingValueCents, 37999);
    assert.equal(b.visits.bookingValueCents, 50000);

    const cross = await reportOf(tenantB, "this_month", clientA);
    assert.equal(cross.moneyIn.totalCents, 0);
    assert.equal(cross.stillOwed.totalCents, 0);
    assert.equal(cross.visits.completedCount, 0);
    assert.equal(cross.deals.wonCount, 0);
    assert.deepEqual(cross.topServices, []);
    assert.deepEqual(cross.topClients, []);
    assert.equal(cross.bookings.madeCount, 0);
    assert.deepEqual(
      a.topClients.map((client) => `${client.name} ${client.amountCents}`),
      ["Top Client Co 5000", "Visit Person A 4500"],
    );
    assert.equal(a.topClients[0].kind, "company");
    assert.equal(a.topClients[0].href, `/companies/${topCompanyA}`);
    assert.equal(a.topClients[1].kind, "contact");
    assert.equal(a.topClients[1].href, `/contacts/${visitContactA}`);
    assert.equal(a.topClients[0].invoiceCount, 1);
    assert.equal(a.topClients[0].sharePercent, 52);
    assert.equal(a.topClientIncome.totalCents, 9500);
    assert.equal(a.topClientIncome.clientCount, 2);
    assert.equal(a.topClientIncome.othersPaidCents, 0);
    assert.equal(a.topClientIncome.othersClientCount, 0);
    assert.deepEqual(
      b.topClients.map((client) => `${client.name} ${client.amountCents}`),
      ["Other Business Person 77777"],
    );
  });

  test("money in adds payments in range and keeps each month total", async () => {
    const dec = await reportOf(tenantA);
    assert.equal(dec.moneyIn.totalCents, 9500);
    assert.deepEqual(
      dec.moneyIn.months.map((month) => ({ key: month.key, amountCents: month.amountCents })),
      [{ key: "2026-12", amountCents: 9500 }],
    );

    const nov = await reportOf(tenantA, "last_month");
    assert.equal(nov.moneyIn.totalCents, 2000);
    assert.deepEqual(
      nov.moneyIn.months.map((month) => ({ key: month.key, amountCents: month.amountCents })),
      [{ key: "2026-11", amountCents: 2000 }],
    );
  });

  test("still owed counts sent invoices with a balance and splits them by today", async () => {
    const dec = await reportOf(tenantA);
    assert.deepEqual(dec.stillOwed, {
      totalCents: 16500,
      notYetDueCents: 7000,
      overdueCents: 9500,
      late1To30Cents: 9500,
      lateOver30Cents: 0,
      notYetDueCount: 2,
      overdueCount: 2,
      late1To30Count: 2,
      lateOver30Count: 0,
    });
    assert.equal(dec.stillOwed.totalCents, dec.stillOwed.notYetDueCents + dec.stillOwed.overdueCents);

    const nov = await reportOf(tenantA, "last_month");
    assert.equal(nov.stillOwed.totalCents, 16500, "still owed is the balance as of today");
  });

  test("visits count completed rows and booking value uses saved visit prices", async () => {
    const dec = await reportOf(tenantA);
    assert.equal(dec.visits.completedCount, 7);
    assert.equal(dec.visits.bookingValueCents, 37999);
    assert.deepEqual(
      dec.topServices.map((service) => `${service.name} ${service.completedCount}`),
      ["Service A 3", "Service B 2", "Service C 1", "Service D 1"],
    );
    assert.deepEqual(
      dec.topServices.map((service) => service.valueCents),
      [19999, 14000, 3000, 1000],
    );
    assert.equal(
      dec.topServices.reduce((sum, service) => sum + service.valueCents, 0),
      dec.visits.bookingValueCents,
      "top services add up to the booking value when every visit has a service",
    );

    const nov = await reportOf(tenantA, "last_month");
    assert.equal(nov.visits.completedCount, 1);
    assert.equal(nov.visits.bookingValueCents, 5000);
    assert.deepEqual(
      nov.topServices.map((service) => `${service.name} ${service.completedCount}`),
      ["Service A 1"],
    );
    assert.equal(nov.topServices[0].valueCents, 5000);
    assert.deepEqual(
      nov.topClients.map((client) => `${client.name} ${client.amountCents}`),
      ["Visit Person A 2000"],
    );

    assert.equal(visitsA.v1.price_cents, 5000);
    assert.equal(visitsA.v6.price_cents, 9999);
  });

  test("won and lost deals follow the archive rules and open pipeline sits at the range end", async () => {
    const dec = await reportOf(tenantA);
    assert.deepEqual(dec.deals, {
      wonCount: 2,
      wonValueCents: 12400,
      lostCount: 1,
      lostValueCents: 8000,
      openCount: 4,
      openValueCents: 9100,
    });

    const nov = await reportOf(tenantA, "last_month");
    assert.deepEqual(nov.deals, {
      wonCount: 1,
      wonValueCents: 9100,
      lostCount: 1,
      lostValueCents: 3000,
      openCount: 7,
      openValueCents: 30300,
    });
  });

  test("empty ranges return zero totals and each block has a plain empty line", async () => {
    const empty = await reportOf(tenantC, "this_month", clientC);
    assert.equal(empty.moneyIn.totalCents, 0);
    assert.deepEqual(empty.moneyIn.months.map((month) => month.amountCents), [0]);
    assert.deepEqual(empty.stillOwed, {
      totalCents: 0,
      notYetDueCents: 0,
      overdueCents: 0,
      late1To30Cents: 0,
      lateOver30Cents: 0,
      notYetDueCount: 0,
      overdueCount: 0,
      late1To30Count: 0,
      lateOver30Count: 0,
    });
    assert.deepEqual(empty.quotes, { acceptedValueCents: 0, averageAcceptedCents: null });
    assert.deepEqual(empty.quoteWin, {
      sentCount: 0,
      acceptedCount: 0,
      winRatePercent: null,
      waitingCents: 0,
      waitingCount: 0,
    });
    assert.equal(REPORT_QUOTE_WIN.empty, "No quotes were sent in this range.");
    assert.equal(quoteWinWords(4, 10), "4 of 10 accepted, 40%");
    assert.equal(quoteWaitingWords(240000, 3, "USD"), "$2,400 waiting on a reply from 3 quotes");
    assert.equal(quoteWaitingWords(50000, 1, "USD"), "$500 waiting on a reply from 1 quote");
    assert.equal(quoteWinWords(0, 0), "0 of 0 accepted, 0%");
    assert.deepEqual(empty.collected, { totalCents: 0 });
    assert.deepEqual(empty.visits, { completedCount: 0, bookingValueCents: 0 });
    assert.deepEqual(empty.deals, {
      wonCount: 0,
      wonValueCents: 0,
      lostCount: 0,
      lostValueCents: 0,
      openCount: 0,
      openValueCents: 0,
    });
    assert.deepEqual(empty.topServices, []);
    assert.equal(REPORT_EMPTY.moneyIn, "No payments received in this range.");
    assert.equal(REPORT_EMPTY.stillOwed, "No sent invoice has a balance.");
    assert.equal(REPORT_EMPTY.visits, "No completed visits in this range.");
    assert.equal(REPORT_EMPTY.deals, "No deal was won or lost in this range.");
    assert.equal(REPORT_EMPTY.topServices, "No service has a completed visit in this range.");
    assert.deepEqual(empty.topClients, []);
    assert.deepEqual(empty.bookings, { madeCount: 0 });
    assert.deepEqual(empty.topClientIncome, {
      totalCents: 0,
      clientCount: 0,
      othersPaidCents: 0,
      othersClientCount: 0,
    });
    assert.equal(REPORT_INCOME.empty, "No money came in during this range.");
    assert.equal(incomeShareWords(240000, 800000), "30% of income");
    assert.equal(incomeOthersWords(310000, 9, "USD"), "Everyone else: $3,100 from 9 clients");
    assert.equal(incomeOthersWords(50000, 1, "USD"), "Everyone else: $500 from 1 client");
    assert.equal(keptCents(400000, 120000), 280000);
    assert.equal(otherCurrencyWords([]), null);
    assert.equal(otherCurrencyWords(["EUR"]), "Payments in EUR are not counted.");
    assert.equal(
      otherCurrencyWords(["EUR", "GBP"]),
      "Payments in EUR and GBP are not counted."
    );
    const received = [
      { invoiceId: "a", companyId: null, contactId: null, currency: "USD", paidOn: "2026-12-02", amountCents: 10000 },
      { invoiceId: "b", companyId: null, contactId: null, currency: "EUR", paidOn: "2026-12-03", amountCents: 90000 },
      { invoiceId: "c", companyId: null, contactId: null, currency: "USD", paidOn: "2026-12-09", amountCents: 5000 },
    ];
    const counted = countedMoney(received, "USD");
    assert.equal(counted.totalCents, 15000, "a euro payment is never added to dollars");
    assert.deepEqual(counted.otherCurrencies, ["EUR"]);
    assert.equal(moneyByMonth(counted.rows).get("2026-12"), 15000);
    assert.deepEqual(countedMoney(received, null), {
      rows: [],
      totalCents: 0,
      otherCurrencies: ["EUR", "USD"],
    });
    assert.equal(REPORT_KEPT.empty, "No money came in or out in this range.");
    assert.equal(REPORT_KEPT.noCurrency, "Set a business currency to see what you kept.");
    assert.equal(overspentWords(100000, 130000, "USD"), "You spent $300 more than you took in.");
    assert.equal(overspentWords(130000, 100000, "USD"), null);
    assert.equal(keptCompareWords(280000, 240000, "USD"), "$400 more than last month");
    assert.equal(keptCompareWords(200000, 240000, "USD"), "$400 less than last month");
    assert.equal(keptCompareWords(240000, 240000, "USD"), "The same as last month");
    assert.equal(keptCompareWords(240000, null, "USD"), null);
    assert.equal(
      REPORT_EMPTY.bookingsPipeline,
      "No bookings or open pipeline in this range yet.",
    );
    assert.equal(JSON.stringify(empty).includes("NaN"), false);
  });

  test("quotes sent in range give the win rate and the accepted values", async () => {
    const dec = await reportOf(tenantD, "this_month", clientD);
    assert.deepEqual(dec.quotes, { acceptedValueCents: 10400, averageAcceptedCents: 5200 });
    assert.deepEqual(dec.quoteWin, {
      sentCount: 4,
      acceptedCount: 2,
      winRatePercent: 50,
      waitingCents: 700,
      waitingCount: 1,
    });
    assert.equal(
      quoteWaitingWords(dec.quoteWin.waitingCents, dec.quoteWin.waitingCount, "USD"),
      "$7 waiting on a reply from 1 quote",
    );
    assert.deepEqual(dec.collected, { totalCents: 5000 });
    assert.equal(
      moneyReportLine({
        sentCount: dec.quoteWin.sentCount,
        acceptedCount: dec.quoteWin.acceptedCount,
        collectedWords: "$50",
      }),
      "4 quotes sent, 2 accepted, $50 collected.",
    );

    const nov = await reportOf(tenantD, "last_month", clientD);
    assert.deepEqual(nov.quotes, { acceptedValueCents: 99900, averageAcceptedCents: 99900 });
    assert.deepEqual(nov.quoteWin, {
      sentCount: 1,
      acceptedCount: 1,
      winRatePercent: 100,
      waitingCents: 0,
      waitingCount: 0,
    });
    assert.deepEqual(nov.collected, { totalCents: 0 });
  });

  test("zero quotes sent shows the plain line and no percentage", async () => {
    const empty = await reportOf(tenantC, "this_month", clientC);
    assert.equal(empty.quoteWin.sentCount, 0);
    assert.equal(empty.quoteWin.winRatePercent, null);
    assert.equal(empty.quotes.averageAcceptedCents, null);
    assert.equal(REPORT_EMPTY.acceptedQuotes, "No accepted quote in this range yet.");
    assert.equal(
      moneyReportLine({ sentCount: 0, acceptedCount: 0, collectedWords: "$0" }),
      "No quotes sent, 0 accepted, $0 collected.",
    );
  });

  test("outstanding invoices split on the day boundaries", async () => {
    const dec = await reportOf(tenantD, "this_month", clientD);
    assert.deepEqual(dec.stillOwed, {
      totalCents: 10000,
      notYetDueCents: 1000,
      overdueCents: 9000,
      late1To30Cents: 5000,
      lateOver30Cents: 4000,
      notYetDueCount: 1,
      overdueCount: 3,
      late1To30Count: 2,
      lateOver30Count: 1,
    });
    assert.equal(
      dec.stillOwed.notYetDueCents + dec.stillOwed.late1To30Cents + dec.stillOwed.lateOver30Cents,
      dec.stillOwed.totalCents,
    );
  });

  test("the money report keeps another business's rows out", async () => {
    const cross = await reportOf(tenantD, "this_month", clientA);
    assert.deepEqual(cross.quotes, { acceptedValueCents: 0, averageAcceptedCents: null });
    assert.equal(cross.quoteWin.sentCount, 0);
    assert.equal(cross.quoteWin.winRatePercent, null);
    assert.deepEqual(cross.collected, { totalCents: 0 });
    assert.equal(cross.stillOwed.totalCents, 0);
    assert.equal(cross.stillOwed.late1To30Count, 0);
    assert.equal(cross.stillOwed.lateOver30Count, 0);
  });

  test("the page shows the money report and each bucket links to the unpaid list", async () => {
    const source = (await import("node:fs")).readFileSync(
      "app/(client)/reports/page.tsx",
      "utf8",
    );
    assert.match(source, /title="Quotes and money"/);
    assert.match(source, /moneyReportLine/);
    assert.match(source, /REPORT_QUOTE_WIN\.empty/);
    assert.match(source, /quoteWinWords\(quoteWin\.acceptedCount, quoteWin\.sentCount\)/);
    assert.match(source, /quoteWaitingWords\(quoteWin\.waitingCents, quoteWin\.waitingCount/);
    assert.match(source, /REPORT_EMPTY\.acceptedQuotes/);
    assert.match(source, /Not yet due/);
    assert.match(source, /1 to 30 days late/);
    assert.match(source, /More than 30 days late/);
    assert.match(source, /reportInvoicesHref\(rangeSlug, "unpaid"\)/);
    assert.match(source, /Collected this range/);
    assert.match(source, /quotes\.averageAcceptedCents/);
    assert.match(source, /quotes\.acceptedValueCents/);
  });

  test("bookings made counts appointments created in the range", async () => {
    const dec = await reportOf(tenantA);
    assert.equal(dec.bookings.madeCount, 10);
    const nov = await reportOf(tenantA, "last_month");
    assert.equal(nov.bookings.madeCount, 1);
  });

  test("the reports page shows the income, top services and bookings and pipeline cards", async () => {
    const source = (await import("node:fs")).readFileSync("app/(client)/reports/page.tsx", "utf8");
    assert.match(source, /title=\{REPORT_INCOME\.title\}/);
    assert.match(source, /REPORT_INCOME\.empty/);
    assert.match(source, /incomeShareWords\(/);
    assert.match(source, /incomeOthersWords\(/);
    assert.match(source, /otherCurrencyWords\(data\.moneyIn\.otherCurrencies\)/);
    assert.match(source, /const inCents = data\.moneyIn\.totalCents;/);
    assert.match(source, /<KeptCard/);
    assert.match(source, /REPORT_KEPT\.title/);
    assert.match(source, /showCompare=\{key === "this_month"\}/);
    assert.match(source, /getKeptLastMonth\(supabase, tenant\.id,/);
    assert.match(source, /client\.href/);
    assert.match(source, /title="Top services"/);
    assert.match(source, /service\.valueCents/);
    assert.match(source, /title="Bookings and pipeline"/);
    assert.match(source, /bookings\.madeCount/);
    assert.match(source, /REPORT_EMPTY\.bookingsPipeline/);
    assert.match(source, /deals\.openValueCents/);
  });

  test("totals match the rows behind them", async () => {
    const dec = await reportOf(tenantA);
    assert.equal(
      dec.moneyIn.totalCents,
      dec.moneyIn.months.reduce((total, month) => total + month.amountCents, 0),
    );
    assert.equal(dec.stillOwed.totalCents, 16500);
    assert.equal(dec.stillOwed.notYetDueCents + dec.stillOwed.overdueCents, dec.stillOwed.totalCents);
    assert.equal(dec.visits.bookingValueCents, 37999);
    assert.equal(dec.deals.wonValueCents + dec.deals.lostValueCents, 20400);
    assert.equal(dec.deals.openValueCents, 9100);
  });

  test("each filtered list count matches the report number on the same records", async () => {
    const dec = await reportOf(tenantA);
    const now = new Date("2026-12-14T08:00:00Z");

    const payments = await listCustomerInvoices(clientA, tenantA, TODAY, {
      paymentRange: { from: dec.range.from, to: dec.range.to },
    });
    assert.equal(payments.ok, true, JSON.stringify(payments));
    assert.equal(payments.data.total, 3);
    assert.equal(
      payments.data.rows.reduce((sum, row) => sum + (row.paidInRangeCents ?? 0), 0),
      dec.moneyIn.totalCents,
      "the invoices with a payment in the range add to Money in",
    );
    assert.equal(
      payments.data.rows.every((row) => (row.paidInRangeCents ?? 0) > 0),
      true,
    );

    const owed = await listCustomerInvoices(clientA, tenantA, TODAY, {
      sentWithBalance: true,
    });
    assert.equal(owed.ok, true, JSON.stringify(owed));
    assert.equal(
      owed.data.total,
      dec.stillOwed.notYetDueCount + dec.stillOwed.overdueCount,
    );
    assert.equal(
      owed.data.rows.reduce((sum, row) => sum + row.owedCents, 0),
      dec.stillOwed.totalCents,
    );
    assert.equal(owed.data.rows.every((row) => row.state === "sent" && row.owedCents > 0), true);

    const visits = await getVisitsPage(
      clientA,
      tenantA,
      TIME_ZONE,
      "USD",
      { view: "past", staffUserId: null, serviceId: null, q: "", reportRange: dec.range },
      1,
      now,
    );
    assert.equal(visits.ok, true, JSON.stringify(visits));
    assert.equal(visits.data.count, dec.visits.completedCount);
    assert.equal(visits.data.totalCents, dec.visits.bookingValueCents);
    assert.equal(visits.data.rows.length, dec.visits.completedCount);
    assert.equal(visits.data.rows.every((row) => row.status === "completed"), true);

    for (const service of dec.topServices) {
      const filtered = await getVisitsPage(
        clientA,
        tenantA,
        TIME_ZONE,
        "USD",
        {
          view: "past",
          staffUserId: null,
          serviceId: service.serviceId,
          q: "",
          reportRange: dec.range,
        },
        1,
        now,
      );
      assert.equal(filtered.ok, true, JSON.stringify(filtered));
      assert.equal(filtered.data.count, service.completedCount, `${service.name} count`);
      assert.equal(filtered.data.rows.every((row) => row.serviceName === service.name), true);
    }

    for (const outcome of ["won", "lost"]) {
      const closed = await listArchivedDeals(clientA, tenantA, {
        limit: 50,
        offset: 0,
        lifecycle: outcome,
        archivedFrom: dec.range.startIso,
        archivedBefore: dec.range.endIso,
      });
      assert.equal(closed.ok, true, JSON.stringify(closed));
      const expectedCount = outcome === "won" ? dec.deals.wonCount : dec.deals.lostCount;
      const expectedValue = outcome === "won" ? dec.deals.wonValueCents : dec.deals.lostValueCents;
      assert.equal(closed.data.total, expectedCount, `${outcome} count`);
      assert.equal(
        closed.data.rows.reduce((sum, row) => sum + Number(row.value_amount ?? 0), 0),
        expectedValue,
        `${outcome} value`,
      );
      assert.equal(closed.data.rows.every((row) => row.contact_lifecycle === outcome), true);
    }

    const nov = await reportOf(tenantA, "last_month");
    const novPayments = await listCustomerInvoices(clientA, tenantA, TODAY, {
      paymentRange: { from: nov.range.from, to: nov.range.to },
    });
    assert.equal(novPayments.ok, true, JSON.stringify(novPayments));
    assert.equal(novPayments.data.total, 1);
    assert.equal(
      novPayments.data.rows.reduce((sum, row) => sum + (row.paidInRangeCents ?? 0), 0),
      nov.moneyIn.totalCents,
    );
    const novVisits = await getVisitsPage(
      clientA,
      tenantA,
      TIME_ZONE,
      "USD",
      { view: "past", staffUserId: null, serviceId: null, q: "", reportRange: nov.range },
      1,
      now,
    );
    assert.equal(novVisits.ok, true, JSON.stringify(novVisits));
    assert.equal(novVisits.data.count, nov.visits.completedCount);
    assert.equal(novVisits.data.totalCents, nov.visits.bookingValueCents);
  });

  test("without a valid report range the plain lists keep all records", async () => {
    const dec = await reportOf(tenantA);
    const now = new Date("2026-12-14T08:00:00Z");

    const allInvoices = await listCustomerInvoices(clientA, tenantA, TODAY);
    assert.equal(allInvoices.ok, true, JSON.stringify(allInvoices));
    assert.equal(allInvoices.data.total, 8);
    assert.equal(
      allInvoices.data.rows.some((row) => row.state === "draft"),
      true,
      "the plain list keeps draft invoices",
    );

    const allVisits = await getVisitsPage(
      clientA,
      tenantA,
      TIME_ZONE,
      "USD",
      { view: "past", staffUserId: null, serviceId: null, q: "" },
      1,
      now,
    );
    assert.equal(allVisits.ok, true, JSON.stringify(allVisits));
    assert.ok(allVisits.data.count > dec.visits.completedCount);
    assert.equal(
      allVisits.data.rows.some((row) => row.status !== "completed"),
      true,
      "the plain list is not completed-only",
    );

    const allDeals = await listArchivedDeals(clientA, tenantA, { limit: 50, offset: 0 });
    assert.equal(allDeals.ok, true, JSON.stringify(allDeals));
    assert.ok(allDeals.data.total > dec.deals.wonCount + dec.deals.lostCount);
  });
}
