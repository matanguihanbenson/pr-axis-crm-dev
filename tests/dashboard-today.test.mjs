import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";

/**
 * The home page's "Needs you today" reader and recent activity reader:
 * tenant scope, each rule, real totals, empty states and rendered links.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP dashboard-today test: Supabase environment is not set.");
} else {
  mock.module("server-only", () => ({}));

  const { getNeedsYouToday } = await import("@/lib/db/dashboard-today");
  const { getRecentActivity } = await import("@/lib/db/dashboard-activity");
  const { NeedsYouToday } = await import("@/components/client/NeedsYouToday");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const NOW = new Date("2026-12-16T12:00:00.000Z");
  const TODAY = "2026-12-16";
  const ENABLED = ["core_crm", "appointment", "instant_reply", "booking_page"];
  const FEATURES = [
    "core_crm:quotes",
    "core_crm:pipeline",
    "appointment:calendar",
    "instant_reply:messages",
  ];
  const ACTIVITY_FEATURES = { hasPipeline: true, hasCalendar: true, hasQuotes: true };

  const tenants = [];
  const users = [];
  const clients = [];

  let tenantA;
  let tenantB;
  let tenantC;
  let clientA;
  let clientB;
  let clientC;

  let contactAlice;
  let contactBob;
  let contactCarol;
  let contactNoMessage;
  let contactOther;
  let invoice1;
  let invoice2;
  let invoice3;
  let invoiceB;
  let visitToday1;
  let visitToday2;
  let visitNext;
  let dealPastDue;
  let dealQuiet;
  let dealToday;
  let dealClosed;
  let dealArchived;
  let dealB;
  let pipelineA;
  let stageA;
  let stageA2;
  let pipelineB;
  let stageB;
  let serviceA;
  let serviceB;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Today QA ${label} ${stamp}`,
        slug: `today-qa-${label}-${stamp}`,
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

  async function makeClient(tenantId, label) {
    const email = `today-${label}-${stamp}@example.com`;
    const password = `Today-${stamp}`;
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

  async function makeContact(tenantId, name, extra = {}) {
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name,
        phone: `+1555${String(stamp).slice(-5)}${Math.floor(Math.random() * 10)}`,
        email: `${name.split(" ")[0].toLowerCase()}-${labelSuffix(name)}-${stamp}@example.com`,
        source: "manual",
        lifecycle: "lead",
        replied: false,
        last_activity_at: "2026-12-14T12:00:00.000Z",
        created_at: "2026-12-01T09:00:00.000Z",
        ...extra,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  function labelSuffix(name) {
    return name.replace(/[^a-z0-9]/gi, "").slice(0, 12).toLowerCase();
  }

  async function makeInvoice(tenantId, number, options) {
    const { data, error } = await service
      .from("customer_invoices")
      .insert({
        tenant_id: tenantId,
        number,
        contact_id: options.contactId ?? null,
        company_id: null,
        quote_id: null,
        issue_date: options.issueDate ?? "2026-11-01",
        due_date: options.dueDate,
        currency: "USD",
        state: options.state ?? "sent",
        total_cents: options.totalCents,
        sent_at: options.sentAt ?? "2026-12-01T10:00:00.000Z",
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

  async function makePipeline(tenantId, label) {
    const existing = await service
      .from("pipelines")
      .select("id")
      .eq("tenant_id", tenantId)
      .order("position", { ascending: true })
      .limit(1)
      .maybeSingle();
    assert.equal(existing.error, null, String(existing.error));
    let pipelineId = existing.data?.id;
    if (!pipelineId) {
      const pipeline = await service
        .from("pipelines")
        .insert({ tenant_id: tenantId, name: `Today ${label} ${stamp}`, position: 0, is_default: true })
        .select("id")
        .single();
      assert.equal(pipeline.error, null, String(pipeline.error));
      pipelineId = pipeline.data.id;
    }
    const stage = await service
      .from("pipeline_stages")
      .insert({ tenant_id: tenantId, pipeline_id: pipelineId, name: `Open ${label} ${stamp}`, position: 50 })
      .select("id")
      .single();
    assert.equal(stage.error, null, String(stage.error));
    return { pipelineId, stageId: stage.data.id };
  }

  async function makeDeal(tenantId, pipelineId, stageId, contactId, title, extra = {}) {
    const { data, error } = await service
      .from("opportunities")
      .insert({
        tenant_id: tenantId,
        pipeline_id: pipelineId,
        stage_id: stageId,
        contact_id: contactId,
        title,
        next_action: "Follow up",
        created_at: "2026-12-01T09:00:00.000Z",
        updated_at: "2026-12-15T12:00:00.000Z",
        ...extra,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeVisit(tenantId, contactId, serviceId, title, startsAt, status = "booked", extra = {}) {
    const start = new Date(startsAt);
    const { data, error } = await service
      .from("appointments")
      .insert({
        tenant_id: tenantId,
        contact_id: contactId,
        service_id: serviceId,
        title,
        starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + 60 * 60_000).toISOString(),
        status,
        is_test: false,
        ...extra,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeMessage(tenantId, contactId, body, at = "2026-12-14T12:00:00.000Z") {
    const { error } = await service.from("messages").insert({
      tenant_id: tenantId,
      contact_id: contactId,
      channel: "sms",
      direction: "inbound",
      body,
      status: "delivered",
      sent_at: at,
      created_at: at,
      is_test: false,
    });
    assert.equal(error, null, String(error));
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    tenantC = await makeTenant("c");
    clientA = await makeClient(tenantA, "a");
    clientB = await makeClient(tenantB, "b");
    clientC = await makeClient(tenantC, "c");

    const svcA = await service
      .from("services")
      .insert({ tenant_id: tenantA, name: "Haircut", price_cents: 5000, length_minutes: 60 })
      .select("id")
      .single();
    assert.equal(svcA.error, null, String(svcA.error));
    serviceA = svcA.data.id;
    const svcB = await service
      .from("services")
      .insert({ tenant_id: tenantB, name: "Other Service", price_cents: 9000, length_minutes: 60 })
      .select("id")
      .single();
    assert.equal(svcB.error, null, String(svcB.error));
    serviceB = svcB.data.id;

    contactAlice = await makeContact(tenantA, "Alice Buyer", {
      notes: "Asked about a quote",
      last_activity_at: "2026-12-14T12:00:00.000Z",
    });
    contactBob = await makeContact(tenantA, "Bob Waiting", {
      replied: false,
      last_activity_at: "2026-12-14T12:00:00.000Z",
    });
    contactCarol = await makeContact(tenantA, "Carol Replied", {
      replied: true,
      last_activity_at: "2026-12-14T12:00:00.000Z",
    });
    contactNoMessage = await makeContact(tenantA, "No Message Lead", {
      replied: false,
      last_activity_at: "2026-12-10T12:00:00.000Z",
    });
    contactOther = await makeContact(tenantB, "Other Buyer", {
      replied: false,
      last_activity_at: "2026-12-14T12:00:00.000Z",
    });

    await makeMessage(tenantA, contactBob, "Can you call me back?");
    await makeMessage(tenantA, contactCarol, "Thanks, that works.");
    await makeMessage(tenantB, contactOther, "Other business question");

    invoice1 = await makeInvoice(tenantA, `TODAY-1-${stamp}`, {
      contactId: contactAlice,
      dueDate: "2026-12-01",
      totalCents: 30000,
    });
    await makePayment(tenantA, invoice1, 5000, "2026-12-05");
    invoice2 = await makeInvoice(tenantA, `TODAY-2-${stamp}`, {
      contactId: contactBob,
      dueDate: "2026-12-05",
      totalCents: 12000,
    });
    invoice3 = await makeInvoice(tenantA, `TODAY-3-${stamp}`, {
      contactId: contactAlice,
      dueDate: "2026-12-10",
      totalCents: 8000,
    });
    await makeInvoice(tenantA, `TODAY-4-${stamp}`, {
      contactId: contactAlice,
      dueDate: "2026-12-20",
      totalCents: 5000,
      sentAt: "2026-12-15T10:00:00.000Z",
      issueDate: "2026-12-15",
    });
    await makeInvoice(tenantA, `TODAY-5-${stamp}`, {
      contactId: contactAlice,
      dueDate: "2026-11-01",
      totalCents: 99999,
      state: "draft",
      sentAt: null,
    });
    invoiceB = await makeInvoice(tenantB, `TODAY-B-${stamp}`, {
      contactId: contactOther,
      dueDate: "2026-11-01",
      totalCents: 500000,
    });

    visitToday1 = await makeVisit(
      tenantA,
      contactAlice,
      serviceA,
      "Haircut",
      "2026-12-16T09:00:00.000Z",
      "booked",
    );
    visitToday2 = await makeVisit(
      tenantA,
      contactBob,
      serviceA,
      "Haircut",
      "2026-12-16T15:00:00.000Z",
      "confirmed",
    );
    await makeVisit(tenantA, contactAlice, serviceA, "Cancelled cut", "2026-12-16T11:00:00.000Z", "cancelled");
    await makeVisit(tenantA, contactAlice, serviceA, "Test cut", "2026-12-16T12:00:00.000Z", "booked", {
      is_test: true,
    });
    visitNext = await makeVisit(
      tenantA,
      contactAlice,
      serviceA,
      "Haircut",
      "2026-12-18T10:00:00.000Z",
      "booked",
    );
    await makeVisit(tenantA, contactBob, serviceA, "Haircut", "2026-12-20T11:00:00.000Z", "confirmed");
    await makeVisit(tenantB, contactOther, serviceB, "Other Service", "2026-12-16T09:00:00.000Z", "booked");

    const pA = await makePipeline(tenantA, "Sales");
    pipelineA = pA.pipelineId;
    stageA = pA.stageId;
    const stage2 = await service
      .from("pipeline_stages")
      .insert({ tenant_id: tenantA, pipeline_id: pipelineA, name: `Nurture ${stamp}`, position: 51 })
      .select("id")
      .single();
    assert.equal(stage2.error, null, String(stage2.error));
    stageA2 = stage2.data.id;
    const pB = await makePipeline(tenantB, "Other");
    pipelineB = pB.pipelineId;
    stageB = pB.stageId;

    dealPastDue = await makeDeal(tenantA, pipelineA, stageA, contactAlice, "Past due deal", {
      action_due: "2026-12-15",
      next_action: "Call back",
    });
    dealQuiet = await makeDeal(tenantA, pipelineA, stageA, contactBob, "Quiet deal", {
      next_action: "Check in",
      updated_at: "2026-12-01T12:00:00.000Z",
    });
    dealToday = await makeDeal(tenantA, pipelineA, stageA, contactAlice, "Due today deal", {
      action_due: "2026-12-16",
      next_action: "Send quote",
    });
    await makeDeal(tenantA, pipelineA, stageA, contactAlice, "Future deal", {
      action_due: "2026-12-20",
      next_action: "Wait",
    });
    dealClosed = await makeDeal(tenantA, pipelineA, stageA, contactAlice, "Closed past due deal", {
      action_due: "2026-12-10",
      next_action: "Closed",
      closed_at: "2026-12-12T00:00:00.000Z",
    });
    dealArchived = await makeDeal(tenantA, pipelineA, stageA, contactAlice, "Archived past due deal", {
      action_due: "2026-12-10",
      next_action: "Archived",
      archived_at: "2026-12-12T00:00:00.000Z",
    });
    dealB = await makeDeal(tenantB, pipelineB, stageB, contactOther, "Other business deal", {
      action_due: "2026-12-10",
      next_action: "Call",
    });

    // Record one real stage move for the recent activity list.
    const moved = await service
      .from("opportunities")
      .update({ stage_id: stageA2 })
      .eq("tenant_id", tenantA)
      .eq("id", dealPastDue);
    assert.equal(moved.error, null, String(moved.error));
    const touched = await service
      .from("opportunities")
      .update({ updated_at: "2026-12-15T12:00:00.000Z" })
      .eq("tenant_id", tenantA)
      .eq("id", dealPastDue);
    assert.equal(touched.error, null, String(touched.error));
  });

  afterAll(async () => {
    for (const client of clients) await client.auth.signOut();
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("overdue invoices count and total match this business's overdue sent records", async () => {
    const snapshot = await getNeedsYouToday(clientA, tenantA, ENABLED, FEATURES, "UTC", NOW, "USD");
    assert.equal(snapshot.overdue.ok, true, snapshot.overdue.ok ? "" : String(snapshot.overdue.error));
    if (!snapshot.overdue.ok) return;
    const { count, totalCents, items } = snapshot.overdue.data;
    assert.equal(count, 3, "only sent, past-due, unpaid invoices count");
    assert.equal(totalCents, 45000, "250 + 120 + 80 owed on the three overdue invoices");
    assert.deepEqual(
      items.map((item) => item.id),
      [invoice1, invoice2],
      "the two oldest overdue invoices are previewed",
    );
    assert.equal(items[0].title, "Alice Buyer");
    assert.match(items[0].detail, /\$250/);
    assert.match(items[0].detail, /15 days late/);
    assert.equal(items[0].href, `/invoices/${invoice1}`);
    assert.equal(items[1].title, "Bob Waiting");
    assert.match(items[1].detail, /\$120/);
    assert.equal(items[1].href, `/invoices/${invoice2}`);
    assert.equal(items.some((item) => item.id === invoice3), false, "the third overdue invoice is only in the total");
  });

  test("visits show today's rows plus the next few upcoming visits with time, contact and service", async () => {
    const snapshot = await getNeedsYouToday(clientA, tenantA, ENABLED, FEATURES, "UTC", NOW, "USD");
    assert.equal(snapshot.visits.ok, true, snapshot.visits.ok ? "" : String(snapshot.visits.error));
    if (!snapshot.visits.ok) return;
    const visits = snapshot.visits.data;
    assert.equal(visits.todayCount, 2, "cancelled and test visits are excluded");
    assert.deepEqual(
      visits.today.map((item) => item.id),
      [visitToday1, visitToday2],
    );
    assert.equal(visits.today[0].title, "Alice Buyer");
    assert.match(visits.today[0].detail, /9:00 AM/);
    assert.match(visits.today[0].detail, /Haircut/);
    assert.equal(visits.today[0].href, `/booking/details/${visitToday1}`);
    assert.equal(visits.upcomingCount, 2);
    assert.equal(visits.upcoming[0].id, visitNext);
    assert.equal(visits.upcoming[0].title, "Alice Buyer");
    assert.match(visits.upcoming[0].detail, /Dec 18/);
    assert.match(visits.upcoming[0].detail, /10:00 AM/);
    assert.match(visits.upcoming[0].detail, /Haircut/);

    const noBookingPage = await getNeedsYouToday(
      clientA,
      tenantA,
      ["core_crm", "appointment"],
      FEATURES,
      "UTC",
      NOW,
      "USD",
    );
    assert.equal(noBookingPage.visits.ok, true);
    if (noBookingPage.visits.ok) {
      assert.match(noBookingPage.visits.data.today[0].href, /^\/calendar\?/);
    }
  });

  test("deals need a nudge only when past due or quiet for 7 days and open", async () => {
    const snapshot = await getNeedsYouToday(clientA, tenantA, ENABLED, FEATURES, "UTC", NOW, "USD");
    assert.equal(snapshot.deals.ok, true, snapshot.deals.ok ? "" : String(snapshot.deals.error));
    if (!snapshot.deals.ok) return;
    assert.equal(snapshot.deals.data.count, 2);
    assert.deepEqual(
      snapshot.deals.data.items.map((item) => item.id),
      [dealPastDue, dealQuiet],
    );
    assert.equal(snapshot.deals.data.items[0].href, `/pipeline/${dealPastDue}`);
    assert.match(snapshot.deals.data.items[0].detail, /Call back/);
    assert.match(snapshot.deals.data.items[0].detail, /due Dec 15, 2026/);
    assert.match(snapshot.deals.data.items[1].detail, /No activity for 7 days/);
    for (const hidden of [dealToday, dealClosed, dealArchived, dealB]) {
      assert.equal(snapshot.deals.data.items.some((item) => item.id === hidden), false);
    }
  });

  test("waiting replies use the replied=false and message signal for this business", async () => {
    const snapshot = await getNeedsYouToday(clientA, tenantA, ENABLED, FEATURES, "UTC", NOW, "USD");
    assert.equal(snapshot.replies.ok, true, snapshot.replies.ok ? "" : String(snapshot.replies.error));
    if (!snapshot.replies.ok) return;
    assert.equal(snapshot.replies.data.count, 1);
    assert.equal(snapshot.replies.data.items[0].id, contactBob);
    assert.equal(snapshot.replies.data.items[0].href, `/messages?c=${contactBob}`);
    assert.equal(snapshot.replies.data.items[0].title, "Bob Waiting");
    assert.equal(snapshot.replies.data.items[0].detail, "Waiting 2 days");
    assert.equal(snapshot.replies.data.items.some((item) => item.id === contactCarol), false);
    assert.equal(snapshot.replies.data.items.some((item) => item.id === contactNoMessage), false);
  });

  test("another business sees only its own rows", async () => {
    const snapshot = await getNeedsYouToday(clientB, tenantB, ENABLED, FEATURES, "UTC", NOW, "USD");
    assert.equal(snapshot.overdue.ok, true);
    assert.equal(snapshot.visits.ok, true);
    assert.equal(snapshot.deals.ok, true);
    assert.equal(snapshot.replies.ok, true);
    if (
      !snapshot.overdue.ok ||
      !snapshot.visits.ok ||
      !snapshot.deals.ok ||
      !snapshot.replies.ok
    ) {
      return;
    }
    assert.equal(snapshot.overdue.data.count, 1);
    assert.equal(snapshot.overdue.data.totalCents, 500000);
    assert.equal(snapshot.overdue.data.items[0].href, `/invoices/${invoiceB}`);
    assert.equal(snapshot.overdue.data.items[0].title, "Other Buyer");
    assert.equal(snapshot.visits.data.todayCount, 1);
    assert.equal(snapshot.visits.data.today[0].title, "Other Buyer");
    assert.deepEqual(snapshot.deals.data.items.map((item) => item.id), [dealB]);
    assert.deepEqual(snapshot.replies.data.items.map((item) => item.id), [contactOther]);
  });

  test("an empty business returns empty blocks and the card renders plain empty lines", async () => {
    const snapshot = await getNeedsYouToday(clientC, tenantC, ENABLED, FEATURES, "UTC", NOW, "USD");
    assert.equal(snapshot.overdue.ok, true);
    assert.equal(snapshot.visits.ok, true);
    assert.equal(snapshot.deals.ok, true);
    assert.equal(snapshot.replies.ok, true);
    if (
      !snapshot.overdue.ok ||
      !snapshot.visits.ok ||
      !snapshot.deals.ok ||
      !snapshot.replies.ok
    ) {
      return;
    }
    assert.equal(snapshot.overdue.data.count, 0);
    assert.equal(snapshot.overdue.data.totalCents, 0);
    assert.deepEqual(snapshot.overdue.data.items, []);
    assert.equal(snapshot.visits.data.todayCount, 0);
    assert.deepEqual(snapshot.visits.data.today, []);
    assert.equal(snapshot.visits.data.upcomingCount, 0);
    assert.deepEqual(snapshot.visits.data.upcoming, []);
    assert.equal(snapshot.deals.data.count, 0);
    assert.deepEqual(snapshot.deals.data.items, []);
    assert.equal(snapshot.replies.data.count, 0);
    assert.deepEqual(snapshot.replies.data.items, []);

    const html = renderToStaticMarkup(
      createElement(NeedsYouToday, {
        currency: "USD",
        sections: [
          {
            key: "invoices",
            title: "Overdue invoices",
            href: "/invoices",
            block: snapshot.overdue.data,
            empty: "No invoice is overdue.",
          },
          {
            key: "visits",
            title: "Today and next visits",
            href: "/visits",
            block: snapshot.visits.data,
            emptyToday: "No visits booked for today.",
            emptyUpcoming: "No upcoming visits are booked.",
          },
          {
            key: "deals",
            title: "Deals that need a nudge",
            href: "/pipeline",
            block: snapshot.deals.data,
            empty: "No deal needs a nudge today.",
            rule: "A deal needs a nudge when its next action is past due or it has no activity for 7 days.",
          },
          {
            key: "replies",
            title: "Waiting for replies",
            href: "/messages?view=reply",
            block: snapshot.replies.data,
            empty: "No message is waiting for a reply.",
          },
        ],
      }),
    );
    assert.match(html, /Needs you today/);
    assert.match(html, /No invoice is overdue\./);
    assert.match(html, /No visits booked for today\./);
    assert.match(html, /No upcoming visits are booked\./);
    assert.match(html, /No deal needs a nudge today\./);
    assert.match(html, /No message is waiting for a reply\./);
    assert.doesNotMatch(html, />0</, "an empty group has no zero count");
    assert.doesNotMatch(html, /\$0/);
  });

  test("the card renders the real totals and linked rows in plain English", async () => {
    const snapshot = await getNeedsYouToday(clientA, tenantA, ENABLED, FEATURES, "UTC", NOW, "USD");
    assert.equal(snapshot.overdue.ok, true);
    assert.equal(snapshot.visits.ok, true);
    assert.equal(snapshot.deals.ok, true);
    assert.equal(snapshot.replies.ok, true);
    if (
      !snapshot.overdue.ok ||
      !snapshot.visits.ok ||
      !snapshot.deals.ok ||
      !snapshot.replies.ok
    ) {
      return;
    }
    const html = renderToStaticMarkup(
      createElement(NeedsYouToday, {
        currency: "USD",
        sections: [
          {
            key: "invoices",
            title: "Overdue invoices",
            href: "/invoices",
            block: snapshot.overdue.data,
            empty: "No invoice is overdue.",
          },
          {
            key: "visits",
            title: "Today and next visits",
            href: "/visits",
            block: snapshot.visits.data,
            emptyToday: "No visits booked for today.",
            emptyUpcoming: "No upcoming visits are booked.",
          },
          {
            key: "deals",
            title: "Deals that need a nudge",
            href: "/pipeline",
            block: snapshot.deals.data,
            empty: "No deal needs a nudge today.",
            rule: "A deal needs a nudge when its next action is past due or it has no activity for 7 days.",
          },
          {
            key: "replies",
            title: "Waiting for replies",
            href: "/messages?view=reply",
            block: snapshot.replies.data,
            empty: "No message is waiting for a reply.",
          },
        ],
      }),
    );
    assert.match(html, /3 invoices/);
    assert.match(html, /\$450 still owed/);
    assert.match(html, /Alice Buyer/);
    assert.match(html, /Haircut/);
    assert.match(html, /Deals that need a nudge/);
    assert.match(html, /Past due next action|next action is past due/);
    assert.match(html, new RegExp(`href="/invoices/${invoice1}"`));
    assert.match(html, new RegExp(`href="/booking/details/${visitToday1}"`));
    assert.match(html, new RegExp(`href="/pipeline/${dealPastDue}"`));
    assert.match(html, new RegExp(`href="/messages\\?c=${contactBob}"`));
  });

  test("recent activity uses shared timeline rows, is newest first, scoped and capped", async () => {
    const full = await getRecentActivity(
      clientA,
      tenantA,
      ENABLED,
      ACTIVITY_FEATURES,
      "UTC",
      NOW,
      50,
    );
    assert.equal(full.ok, true, full.ok ? "" : String(full.error));
    if (!full.ok) return;
    const kinds = new Set(full.data.map((entry) => entry.kind));
    for (const kind of ["note", "deal", "pipeline", "visit", "invoice"]) {
      assert.ok(kinds.has(kind), `recent activity includes ${kind}`);
    }
    assert.ok(
      full.data.every((entry) =>
        /^\/(contacts|pipeline|booking\/details|invoices)\//.test(entry.href),
      ),
      "every entry links to a record",
    );
    const text = JSON.stringify(full.data);
    assert.equal(text.includes("Other Buyer"), false);
    assert.equal(text.includes("Other business deal"), false);
    assert.equal(text.includes("Other Service"), false);

    const five = await getRecentActivity(
      clientA,
      tenantA,
      ENABLED,
      ACTIVITY_FEATURES,
      "UTC",
      NOW,
      5,
    );
    assert.equal(five.ok, true);
    if (!five.ok) return;
    assert.equal(five.data.length, 5, "the home list keeps about five entries");
    for (let index = 1; index < five.data.length; index += 1) {
      assert.ok(five.data[index - 1].at >= five.data[index].at, "newest entry first");
    }

    const empty = await getRecentActivity(
      clientC,
      tenantC,
      ENABLED,
      ACTIVITY_FEATURES,
      "UTC",
      NOW,
      5,
    );
    assert.equal(empty.ok, true);
    if (empty.ok) assert.deepEqual(empty.data, []);
  });
}
