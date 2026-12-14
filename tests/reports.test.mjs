import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * The reports page counts rows, it does not guess. This test writes a known
 * month and a known month before it, then reads the numbers and the sentences
 * back: only this business's rows count, a cancelled appointment is not kept,
 * money won needs a won deal inside the range, the change sentence needs data
 * in both months, a service counts its rows, and the source split adds up.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP reports test: Supabase environment is not set.");
} else {
  const {
    appointmentsSentence,
    bestSourceSentence,
    busiestSentence,
    getReports,
    openSentence,
    peopleSentence,
    reportRange,
    wonSentence,
  } = await import("@/lib/db/reports");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const TODAY = "2026-12-14";
  const stamp = Date.now();
  const tenants = [];
  const users = [];

  let tenantA;
  let tenantB;
  let tenantC;
  let clientA;
  let clientB;
  let clientC;
  let stagesA;

  async function makeTenant(label) {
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
        timezone: "UTC",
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
    return { client: signed, userId: created.data.user.id };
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

  async function makeContact(tenantId, name, source, createdAt) {
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name,
        phone: `+1668${String(stamp).slice(-6)}${Math.floor(Math.random() * 90 + 10)}`,
        source,
        lifecycle: "lead",
        created_at: createdAt,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeDeal(tenantId, ids, contactId, amount) {
    const { data, error } = await service
      .from("opportunities")
      .insert({
        tenant_id: tenantId,
        pipeline_id: ids.pipelineId,
        stage_id: ids.open,
        contact_id: contactId,
        title: `Open deal ${stamp} ${amount}`,
        next_action: "Call back",
        value_amount: amount,
        value_currency_code: "USD",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  /**
   * A won deal the way the app makes one: the lead changes state, then the
   * deal row is deleted and the archive trigger keeps it. The day of the win is
   * the archive date, so the test sets it.
   */
  async function makeClosedDeal(tenantId, ids, contactId, amount, at, lifecycle) {
    const marked = await service
      .from("contacts")
      .update(
        lifecycle === "won"
          ? { lifecycle: "won", won_at: at }
          : { lifecycle: "lost", lost_at: at, lost_reason: "Price" },
      )
      .eq("id", contactId);
    assert.equal(marked.error, null, String(marked.error));

    const { data, error } = await service
      .from("opportunities")
      .insert({
        tenant_id: tenantId,
        pipeline_id: ids.pipelineId,
        stage_id: ids.open,
        contact_id: contactId,
        title: `Closed deal ${stamp} ${amount} ${lifecycle}`,
        next_action: "Call back",
        value_amount: amount,
        value_currency_code: "USD",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));

    const removed = await service.from("opportunities").delete().eq("id", data.id);
    assert.equal(removed.error, null, String(removed.error));

    const dated = await service
      .from("opportunity_archive")
      .update({ archived_at: at })
      .eq("opportunity_id", data.id)
      .select("id, contact_lifecycle");
    assert.equal(dated.error, null, String(dated.error));
    assert.equal(dated.data.length, 1, "the delete wrote one archive row");
    assert.equal(dated.data[0].contact_lifecycle, lifecycle);
    return data.id;
  }

  async function makeAppointment(tenantId, contactId, startsAt, status, method) {
    const { data, error } = await service
      .from("appointments")
      .insert({
        tenant_id: tenantId,
        contact_id: contactId,
        title: `Appointment ${stamp} ${method ?? status}`,
        starts_at: startsAt,
        ends_at: new Date(new Date(startsAt).getTime() + 3600_000).toISOString(),
        booking_date: startsAt.slice(0, 10),
        status,
        meeting_method:
          method == null ? null : { id: method.id, label: method.label, details: "" },
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  const IN_PERSON = { id: "in_person", label: "In person" };
  const VIDEO = { id: "video", label: "Video call" };
  const PHONE = { id: "phone", label: "Phone call" };

  let c1;
  let c2;
  let c3;

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    tenantC = await makeTenant("c");
    clientA = (await makeUser(tenantA, "a")).client;
    clientB = (await makeUser(tenantB, "b")).client;
    clientC = (await makeUser(tenantC, "c")).client;

    stagesA = await stages(tenantA);

    c1 = await makeContact(tenantA, "Rosa Lim", "form", "2026-12-02T09:00:00Z");
    c2 = await makeContact(tenantA, "Dan Cruz", "form", "2026-12-05T09:00:00Z");
    c3 = await makeContact(tenantA, "Anne Go", "manual", "2026-12-10T09:00:00Z");
    const c4 = await makeContact(tenantA, "Old Person", "email", "2026-11-20T09:00:00Z");

    // Won inside the range: 5,000 + 7,400 = 12,400 over 2 deals.
    await makeClosedDeal(tenantA, stagesA, c1, 5000, "2026-12-03T10:00:00Z", "won");
    await makeClosedDeal(tenantA, stagesA, c2, 7400, "2026-12-09T10:00:00Z", "won");
    // Won before the range: the month before, 9,100 over 1 deal.
    await makeClosedDeal(tenantA, stagesA, c4, 9100, "2026-11-15T10:00:00Z", "won");
    // Won after the range, and a lost deal inside it: neither is money won.
    await makeClosedDeal(tenantA, stagesA, c3, 4000, "2027-01-05T10:00:00Z", "won");
    await makeClosedDeal(tenantA, stagesA, c3, 8000, "2026-12-06T10:00:00Z", "lost");
    // Still open.
    await makeDeal(tenantA, stagesA, c3, 2500);

    await makeAppointment(tenantA, c1, "2026-12-02T11:00:00Z", "completed", IN_PERSON);
    await makeAppointment(tenantA, c2, "2026-12-05T11:00:00Z", "completed", IN_PERSON);
    await makeAppointment(tenantA, c3, "2026-12-10T11:00:00Z", "confirmed", VIDEO);
    await makeAppointment(tenantA, c1, "2026-12-04T11:00:00Z", "cancelled", IN_PERSON);
    await makeAppointment(tenantA, c2, "2026-12-07T11:00:00Z", "no_show", PHONE);
    await makeAppointment(tenantA, c1, "2026-12-11T11:00:00Z", "cancelled", VIDEO);

    // Another business with a busy December: none of it may reach A's report.
    const idsB = await stages(tenantB);
    const personB = await makeContact(tenantB, "Other Business Person", "form", "2026-12-04T09:00:00Z");
    await makeClosedDeal(tenantB, idsB, personB, 99999, "2026-12-04T10:00:00Z", "won");
    await makeAppointment(tenantB, personB, "2026-12-04T11:00:00Z", "completed", IN_PERSON);

    // A business with one won deal this month and nothing the month before.
    const idsC = await stages(tenantC);
    const personC = await makeContact(tenantC, "Quiet Person", "form", "2026-12-08T09:00:00Z");
    await makeClosedDeal(tenantC, idsC, personC, 1000, "2026-12-08T10:00:00Z", "won");
  });

  afterAll(async () => {
    for (const client of [clientA, clientB, clientC]) if (client) await client.auth.signOut();
    for (const id of tenants) {
      await service.from("appointments").delete().eq("tenant_id", id);
      await service.from("opportunity_archive").delete().eq("tenant_id", id);
      await service.from("opportunities").delete().eq("tenant_id", id);
      await service.from("contacts").delete().eq("tenant_id", id);
    }
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  async function reportOf(tenantId, client = clientA) {
    const result = await getReports(client ?? service, tenantId, {
      key: "this_month",
      today: TODAY,
      currency: "USD",
    });
    assert.equal(result.ok, true, JSON.stringify(result));
    return result.data;
  }

  test("the range is the month of the day it is asked about", () => {
    const range = reportRange("this_month", TODAY);
    assert.deepEqual(
      { from: range.from, to: range.to, label: range.label },
      { from: "2026-12-01", to: "2026-12-31", label: "this month" },
    );
    assert.deepEqual(
      { from: range.previous.from, to: range.previous.to, label: range.previous.label },
      { from: "2026-11-01", to: "2026-11-30", label: "last month" },
    );
    assert.deepEqual(
      { from: reportRange("this_year", TODAY).from, to: reportRange("this_year", TODAY).to },
      { from: "2026-01-01", to: "2026-12-31" },
    );
  });

  test("only this business's rows count", async () => {
    const data = await reportOf(tenantA);
    assert.equal(data.won.count, 2, "A won 2 deals in December, not B's one");
    assert.equal(data.won.amount, 12400);
    assert.equal(data.open.count, 1);
    assert.equal(data.people.total, 3, "three people came in for A, not B's one");
    assert.equal(data.appointments.made, 6);

    const theirs = await reportOf(tenantB, clientB);
    assert.equal(theirs.won.count, 1);
    assert.equal(theirs.won.amount, 99999);
    assert.equal(theirs.people.total, 1);
  });

  test("money won counts only won deals inside the range", async () => {
    const data = await reportOf(tenantA);
    const sentence = wonSentence(data);
    assert.equal(data.won.count, 2);
    assert.equal(data.won.amount, 12400);
    assert.equal(sentence, "You won 2 deals for $12,400 this month, up from $9,100 last month.");
    const nextMonth = reportRange("last_month", TODAY);
    assert.equal(nextMonth.from, "2026-11-01");
  });

  test("a cancelled appointment is not counted as kept", async () => {
    const data = await reportOf(tenantA);
    assert.deepEqual(data.appointments, { made: 6, kept: 3, cancelled: 2, noShow: 1 });
    assert.equal(
      appointmentsSentence(data),
      "You made 6 appointments this month: 3 kept, 2 cancelled and 1 did not show.",
    );
  });

  test("the change sentence appears only when the earlier month has data", async () => {
    const withPrevious = wonSentence(await reportOf(tenantA));
    assert.ok(withPrevious.includes("up from $9,100 last month"), withPrevious);

    const noPrevious = wonSentence(await reportOf(tenantC, clientC));
    assert.equal(noPrevious, "You won 1 deal for $1,000 this month.");
    assert.equal(noPrevious.includes("up from"), false);
    assert.equal(noPrevious.includes("down from"), false);
  });

  test("the busiest service counts the rows correctly", async () => {
    const data = await reportOf(tenantA);
    const byLabel = Object.fromEntries(data.services.map((row) => [row.label, row]));
    assert.equal(byLabel["In person"].booked, 3);
    assert.equal(byLabel["Video call"].booked, 2);
    assert.equal(byLabel["Phone call"].booked, 1);
    assert.equal(byLabel["In person"].amount, 12400, "the money of the people served in person");
    assert.deepEqual(
      data.busiest.map((row) => `${row.label} ${row.count}`),
      ["In person 3", "Video call 2", "Phone call 1"],
    );
    assert.equal(
      busiestSentence(data),
      "Your busiest meeting types this month: In person (3), Video call (2), Phone call (1).",
    );
  });

  test("the source split adds up to the total people", async () => {
    const data = await reportOf(tenantA);
    const sum = data.people.rows.reduce((total, row) => total + row.count, 0);
    assert.equal(sum, data.people.total);
    assert.equal(data.people.total, 3);
    assert.equal(
      peopleSentence(data),
      "3 people came in this month: 2 from Website form, 1 from Added by hand.",
    );
    assert.deepEqual(data.bestSource, { key: "form", label: "Website form", count: 2 });
    assert.equal(
      bestSourceSentence(data),
      "The most people you served came from Website form: 2 people this month.",
    );
    assert.equal(openSentence(data), "1 deal is open, worth $2,500.");
  });
}
