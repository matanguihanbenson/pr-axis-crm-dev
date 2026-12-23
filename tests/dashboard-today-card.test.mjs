import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";
import { DashboardTodayCard } from "@/components/client/DashboardTodayCard";
import {
  TODAY_CARD_COPY,
  TODAY_CARD_LIMIT,
  todayCardRestLabel,
} from "@/lib/dashboard-today-card";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP dashboard-today-card database test: Supabase environment is not set.");
} else {
  mock.module("server-only", () => ({}));

  const { getDashboardTodayCard } = await import("@/lib/db/dashboard-today-card");
  const { listTasks } = await import("@/lib/db/tasks");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const NOW = new Date("2026-12-16T18:00:00.000Z");
  const MANILA_TODAY = "2026-12-17";
  const UTC_TODAY = "2026-12-16";
  const ALL_FEATURES = [
    "core_crm:quotes",
    "core_crm:projects",
    "core_crm:tasks",
    "core_crm:leads",
  ];

  const tenants = [];
  const users = [];
  const clients = [];

  let tenantA;
  let tenantB;
  let owner;
  let staff;
  let extraOne;
  let extraTwo;
  let otherOwner;
  let projectA;
  let projectB;
  let task1;
  let task2;
  let task3;
  let task4;
  let task5;
  let invoice1;
  let invoice2;
  let invoice3;
  let invoice4;
  let invoice5;
  let lead1;
  let lead2;
  let lead3;
  const timerIds = [];

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Today card QA ${label} ${stamp}`,
        slug: `today-card-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "Asia/Manila",
        currency_code: "USD",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function makeUser(tenantId, label, role = "client_user", fullName = label) {
    const email = `today-card-${label}-${stamp}@example.com`;
    const password = `TodayCard-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: created.data.user.id, role });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({
        tenant_id: tenantId,
        active_tenant_id: tenantId,
        full_name: fullName,
      })
      .eq("id", created.data.user.id);
    assert.equal(profile.error, null, String(profile.error));
    const signed = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await signed.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, String(signIn.error));
    clients.push(signed);
    return { client: signed, userId: created.data.user.id };
  }

  async function makeProject(tenantId, name) {
    const { data, error } = await service
      .from("projects")
      .insert({ tenant_id: tenantId, name, stage: "plan" })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeTask(tenantId, title, dueDate, ownerId, projectId, extra = {}) {
    const { data, error } = await service
      .from("tasks")
      .insert({
        tenant_id: tenantId,
        title,
        due_date: dueDate,
        owner: ownerId,
        project_id: projectId,
        ...extra,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeContact(tenantId, name, extra = {}) {
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name,
        phone: `+1555${String(stamp).slice(-5)}${Math.floor(Math.random() * 10)}`,
        email: `${name.replace(/[^a-z0-9]/gi, "").slice(0, 12).toLowerCase()}-${stamp}@example.com`,
        source: "manual",
        lifecycle: "lead",
        replied: false,
        last_activity_at: "2026-12-11T18:00:00.000Z",
        created_at: "2026-12-10T18:00:00.000Z",
        ...extra,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeMessage(tenantId, contactId, at = "2026-12-11T18:00:00.000Z") {
    const { error } = await service.from("messages").insert({
      tenant_id: tenantId,
      contact_id: contactId,
      channel: "sms",
      direction: "outbound",
      body: "We will call you.",
      status: "sent",
      sent_at: at,
      created_at: at,
      is_test: false,
    });
    assert.equal(error, null, String(error));
  }

  async function makeInvoice(tenantId, number, options) {
    const state = options.state ?? "sent";
    const { data, error } = await service
      .from("customer_invoices")
      .insert({
        tenant_id: tenantId,
        number,
        contact_id: options.contactId ?? null,
        company_id: null,
        quote_id: null,
        issue_date: options.issueDate ?? "2026-11-20",
        due_date: options.dueDate,
        currency: "USD",
        state,
        total_cents: options.totalCents,
        sent_at: state === "sent" || state === "paid" ? "2026-11-20T00:00:00.000Z" : null,
        paid_at: state === "paid" ? "2026-12-01T00:00:00.000Z" : null,
        voided_at: state === "void" ? "2026-12-02T00:00:00.000Z" : null,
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

  async function makeTimer(tenantId, userId, projectId, taskId, startedAt) {
    const { data, error } = await service
      .from("time_entries")
      .insert({
        tenant_id: tenantId,
        project_id: projectId,
        task_id: taskId,
        created_by: userId,
        minutes: null,
        spent_on: "2026-12-17",
        started_at: startedAt,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    timerIds.push(data.id);
    return data.id;
  }

  function readCard(client, tenantId, overrides = {}) {
    return getDashboardTodayCard(client, tenantId, {
      enabledModuleIds: ["core_crm"],
      enabledFeatureKeys: ALL_FEATURES,
      timeZone: "Asia/Manila",
      now: NOW,
      currency: "USD",
      userId: owner.userId,
      role: "client_admin",
      ...overrides,
    });
  }

  function groupByKey(data, key) {
    return data.groups.find((group) => group.key === key);
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    owner = await makeUser(tenantA, "owner", "client_admin", "Benny Owner");
    staff = await makeUser(tenantA, "staff", "client_user", "Sam Staff");
    extraOne = await makeUser(tenantA, "extra-one", "client_user", "Ana One");
    extraTwo = await makeUser(tenantA, "extra-two", "client_user", "Leo Two");
    otherOwner = await makeUser(tenantB, "owner-b", "client_admin", "Other Owner");

    projectA = await makeProject(tenantA, "Website rebuild");
    projectB = await makeProject(tenantB, "Other business site");

    task1 = await makeTask(tenantA, "Task one", "2026-12-10", owner.userId, projectA);
    task2 = await makeTask(tenantA, "Task two", "2026-12-12", staff.userId, projectA);
    task3 = await makeTask(tenantA, "Task three", "2026-12-14", null, projectA);
    task4 = await makeTask(tenantA, "Task four", "2026-12-15", owner.userId, projectA);
    task5 = await makeTask(tenantA, "Task five", "2026-12-17", staff.userId, projectA);
    await makeTask(tenantA, "Done task", "2026-12-15", owner.userId, projectA, {
      status: "done",
      done_at: "2026-12-16T08:00:00.000Z",
    });
    await makeTask(tenantA, "Future task", "2026-12-18", owner.userId, projectA);
    await makeTask(tenantB, "Other task", "2026-12-15", otherOwner.userId, projectB);

    const buyer = {
      lifecycle: "won",
      won_at: "2026-11-01T00:00:00.000Z",
      created_at: "2026-11-01T00:00:00.000Z",
      last_activity_at: "2026-11-02T00:00:00.000Z",
    };
    const alice = await makeContact(tenantA, "Alice Buyer", buyer);
    const bob = await makeContact(tenantA, "Bob Buyer", buyer);
    const carol = await makeContact(tenantA, "Carol Buyer", buyer);
    const dave = await makeContact(tenantA, "Dave Buyer", buyer);
    const erin = await makeContact(tenantA, "Erin Buyer", buyer);

    invoice1 = await makeInvoice(tenantA, `TODAYC-1-${stamp}`, {
      contactId: alice,
      dueDate: "2026-12-01",
      totalCents: 30000,
    });
    await makePayment(tenantA, invoice1, 5000, "2026-12-05");
    invoice2 = await makeInvoice(tenantA, `TODAYC-2-${stamp}`, {
      contactId: bob,
      dueDate: "2026-12-05",
      totalCents: 12000,
    });
    invoice3 = await makeInvoice(tenantA, `TODAYC-3-${stamp}`, {
      contactId: carol,
      dueDate: "2026-12-10",
      totalCents: 8000,
    });
    invoice4 = await makeInvoice(tenantA, `TODAYC-4-${stamp}`, {
      contactId: dave,
      dueDate: "2026-12-15",
      totalCents: 5000,
    });
    invoice5 = await makeInvoice(tenantA, `TODAYC-5-${stamp}`, {
      contactId: erin,
      dueDate: "2026-12-16",
      totalCents: 4000,
    });
    await makeInvoice(tenantA, `TODAYC-D-${stamp}`, {
      contactId: alice,
      dueDate: "2026-12-01",
      totalCents: 99999,
      state: "draft",
    });
    await makeInvoice(tenantA, `TODAYC-P-${stamp}`, {
      contactId: alice,
      dueDate: "2026-12-01",
      totalCents: 77777,
      state: "paid",
    });
    await makeInvoice(tenantA, `TODAYC-F-${stamp}`, {
      contactId: alice,
      dueDate: "2026-12-20",
      totalCents: 9000,
    });
    await makeInvoice(tenantB, `TODAYC-B-${stamp}`, {
      dueDate: "2026-12-01",
      totalCents: 60000,
    });

    lead1 = await makeContact(tenantA, "Lead One", {
      replied: false,
      last_activity_at: "2026-12-11T18:00:00.000Z",
      created_at: "2026-12-10T18:00:00.000Z",
    });
    await makeMessage(tenantA, lead1, "2026-12-11T18:00:00.000Z");
    lead2 = await makeContact(tenantA, "Lead Two", {
      replied: false,
      last_activity_at: "2026-12-12T18:00:00.000Z",
      created_at: "2026-12-11T18:00:00.000Z",
    });
    lead3 = await makeContact(tenantA, "Lead Three", {
      replied: true,
      last_activity_at: "2026-12-14T18:00:00.000Z",
      created_at: "2026-12-13T18:00:00.000Z",
    });
    await makeContact(tenantA, "Lead Four", {
      replied: false,
      last_activity_at: "2026-12-15T17:00:00.000Z",
      created_at: "2026-12-14T17:00:00.000Z",
    });
    await makeContact(tenantA, "Lead Five", {
      replied: false,
      last_activity_at: "2026-12-15T16:00:00.000Z",
      created_at: "2026-12-14T16:00:00.000Z",
    });
    const repliedLead = await makeContact(tenantA, "Replied Lead", {
      replied: true,
      last_activity_at: "2026-12-10T18:00:00.000Z",
      created_at: "2026-12-09T18:00:00.000Z",
    });
    await makeMessage(tenantA, repliedLead, "2026-12-10T18:00:00.000Z");
    await makeContact(tenantA, "Recent Lead", {
      replied: false,
      last_activity_at: "2026-12-16T16:00:00.000Z",
      created_at: "2026-12-16T16:00:00.000Z",
    });
    await makeContact(tenantA, "Won Lead", {
      lifecycle: "won",
      won_at: "2026-12-10T18:00:00.000Z",
      replied: false,
      last_activity_at: "2026-12-10T18:00:00.000Z",
      created_at: "2026-12-09T18:00:00.000Z",
    });
    await makeContact(tenantA, "Deleted Lead", {
      replied: false,
      last_activity_at: "2026-12-10T18:00:00.000Z",
      created_at: "2026-12-09T18:00:00.000Z",
      deleted_at: "2026-12-15T00:00:00.000Z",
    });
    await makeContact(tenantB, "Other Lead", {
      replied: false,
      last_activity_at: "2026-12-10T18:00:00.000Z",
      created_at: "2026-12-09T18:00:00.000Z",
    });

    await makeTimer(tenantA, owner.userId, projectA, task1, "2026-12-16T16:30:00.000Z");
    await makeTimer(tenantA, staff.userId, projectA, task2, "2026-12-16T16:00:00.000Z");
    await makeTimer(tenantA, extraOne.userId, projectA, task4, "2026-12-16T17:30:00.000Z");
    await makeTimer(tenantA, extraTwo.userId, projectA, null, "2026-12-16T17:50:00.000Z");
    await makeTimer(tenantB, otherOwner.userId, projectB, null, "2026-12-16T15:00:00.000Z");
  });

  afterAll(async () => {
    for (const client of clients) await client.auth.signOut();
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("no feature reads nothing and the empty card says one calm line", async () => {
    const log = [];
    const fake = {
      from(table) {
        log.push(table);
        return new Proxy(
          {},
          {
            get(_target, prop) {
              if (prop === "then") return (resolve) => resolve({ data: [], error: null, count: 0 });
              return () => fake.from(table);
            },
          },
        );
      },
      rpc(name) {
        log.push(name);
        return Promise.resolve({ data: null, error: null });
      },
    };
    const result = await getDashboardTodayCard(fake, "tenant", {
      enabledModuleIds: ["core_crm"],
      enabledFeatureKeys: [],
      timeZone: "UTC",
      now: NOW,
      currency: "USD",
      userId: "user",
      role: "client_admin",
    });
    assert.equal(result.ok, true, JSON.stringify(result));
    if (result.ok) {
      assert.equal(result.data.today, UTC_TODAY);
      assert.deepEqual(result.data.groups, []);
      const html = renderToStaticMarkup(createElement(DashboardTodayCard, { data: result.data }));
      assert.ok(html.includes(">Today<"));
      assert.equal((html.match(new RegExp(TODAY_CARD_COPY.empty, "g")) ?? []).length, 1);
      assert.equal(html.includes("Late invoices"), false);
      assert.equal(html.includes("Tasks due"), false);
      assert.equal(html.includes("Leads to answer"), false);
      assert.equal(html.includes("Running timers"), false);
    }
    assert.deepEqual(log, [], "no table is read when every group is off");

    assert.equal(TODAY_CARD_LIMIT, 3);
    assert.equal(todayCardRestLabel("lateInvoices", 2), "2 more late invoices");
    assert.equal(todayCardRestLabel("lateInvoices", 1), "1 more late invoice");
    assert.equal(todayCardRestLabel("tasksDue", 2), "2 more tasks");
    assert.equal(todayCardRestLabel("leadsToAnswer", 2), "2 more leads");
  });

  test("owner sees all four groups, worst three with the rest count, and every running timer", async () => {
    const result = await readCard(owner.client, tenantA);
    assert.equal(result.ok, true, JSON.stringify(result));
    if (!result.ok) return;
    assert.equal(result.data.today, MANILA_TODAY, "the business day is Asia/Manila, not UTC");
    assert.deepEqual(
      result.data.groups.map((group) => group.key),
      ["lateInvoices", "tasksDue", "leadsToAnswer", "runningTimers"],
    );

    const invoices = groupByKey(result.data, "lateInvoices");
    assert.equal(invoices.total, 5);
    assert.equal(invoices.rows.length, 3);
    assert.equal(invoices.rest, 2);
    assert.equal(invoices.restLabel, "2 more late invoices");
    assert.equal(invoices.href, "/reports?view=owed");
    assert.deepEqual(
      invoices.rows.map((row) => row.id),
      [invoice1, invoice2, invoice3],
    );
    assert.equal(invoices.rows[0].title, "Alice Buyer");
    assert.match(invoices.rows[0].detail, /\$250/);
    assert.match(invoices.rows[0].detail, /16 days late/);
    assert.equal(invoices.rows[0].href, `/invoices/${invoice1}`);

    const tasks = groupByKey(result.data, "tasksDue");
    assert.equal(tasks.total, 5);
    assert.equal(tasks.rows.length, 3);
    assert.equal(tasks.rest, 2);
    assert.equal(tasks.restLabel, "2 more tasks");
    assert.equal(tasks.href, "/tasks");
    assert.deepEqual(
      tasks.rows.map((row) => row.id),
      [task1, task2, task3],
    );
    assert.equal(tasks.rows[0].title, "Task one");
    assert.equal(tasks.rows[0].detail, "Website rebuild · 7 days late");
    assert.equal(tasks.rows[0].href, `/tasks/${task1}`);

    const leads = groupByKey(result.data, "leadsToAnswer");
    assert.equal(leads.total, 5);
    assert.equal(leads.rows.length, 3);
    assert.equal(leads.rest, 2);
    assert.equal(leads.restLabel, "2 more leads");
    assert.deepEqual(
      leads.rows.map((row) => row.id),
      [lead1, lead2, lead3],
    );
    assert.equal(leads.rows[0].title, "Lead One");
    assert.equal(leads.rows[0].detail, "Waiting 5 days");
    assert.equal(leads.rows[0].href, `/leads/${lead1}`);

    const timers = groupByKey(result.data, "runningTimers");
    assert.equal(timers.total, 4);
    assert.equal(timers.rows.length, 4, "running timers show all rows, not three");
    assert.equal(timers.rest, 0);
    assert.equal(timers.restLabel, null);
    assert.equal(timers.rows[0].title, "Task two");
    assert.equal(timers.rows[0].detail, "Website rebuild · Sam Staff · 2h");
    assert.equal(timers.rows[0].href, `/tasks/${task2}`);
    assert.equal(timers.rows[1].title, "Task one");
    assert.equal(timers.rows[1].detail, "Website rebuild · Benny Owner · 1h 30m");
    assert.equal(timers.rows[1].href, `/tasks/${task1}`);
    assert.equal(timers.rows[3].title, "No task");
    assert.equal(timers.rows[3].detail, "Website rebuild · Leo Two · 10m");
    assert.equal(timers.rows[3].href, `/projects/${projectA}`);

    const html = renderToStaticMarkup(createElement(DashboardTodayCard, { data: result.data }));
    assert.ok(html.includes(">Today<"));
    assert.ok(html.includes("Late invoices"));
    assert.ok(html.includes("Tasks due"));
    assert.ok(html.includes("Leads to answer"));
    assert.ok(html.includes("Running timers"));
    assert.ok(html.includes("2 more late invoices"));
    assert.ok(html.includes('href="/reports?view=owed"'));
    assert.ok(html.includes("16 days late"));
    assert.ok(html.includes("Website rebuild · 7 days late"));
    assert.ok(html.includes("Waiting 5 days"));
    assert.ok(html.includes("Benny Owner · 1h 30m"));
    assert.ok(html.includes("Leo Two · 10m"));
    assert.ok(html.includes(`href="/tasks/${task1}"`));
    assert.equal(html.includes("Nothing needs you today."), false);
  });

  test("staff see their own tasks and own timer; invoices and leads follow the pages", async () => {
    const result = await readCard(staff.client, tenantA, {
      userId: staff.userId,
      role: "client_user",
    });
    assert.equal(result.ok, true, JSON.stringify(result));
    if (!result.ok) return;

    const invoices = groupByKey(result.data, "lateInvoices");
    assert.equal(invoices.total, 5, "Invoices shows staff the business rows");
    assert.equal(invoices.rows.length, 3);

    const leads = groupByKey(result.data, "leadsToAnswer");
    assert.equal(leads.total, 5, "Leads shows staff the business rows");

    const tasks = groupByKey(result.data, "tasksDue");
    assert.equal(tasks.total, 2, "staff get only tasks assigned to them");
    assert.deepEqual(
      tasks.rows.map((row) => row.id),
      [task2, task5],
    );
    assert.equal(tasks.rows[0].detail, "Website rebuild · 5 days late");
    assert.equal(tasks.rows[1].detail, "Website rebuild · due today");
    assert.equal(tasks.rest, 0);

    const timers = groupByKey(result.data, "runningTimers");
    assert.equal(timers.total, 1, "staff get only their own running timer");
    assert.equal(timers.rows[0].title, "Task two");
    assert.equal(timers.rows[0].detail, "Website rebuild · Sam Staff · 2h");
  });

  test("each group hides when its own feature is off", async () => {
    const noQuotes = await readCard(owner.client, tenantA, {
      enabledFeatureKeys: ALL_FEATURES.filter((key) => key !== "core_crm:quotes"),
    });
    assert.equal(noQuotes.ok, true, JSON.stringify(noQuotes));
    if (noQuotes.ok) {
      assert.equal(groupByKey(noQuotes.data, "lateInvoices"), undefined);
      assert.ok(groupByKey(noQuotes.data, "tasksDue"));
      assert.ok(groupByKey(noQuotes.data, "leadsToAnswer"));
      assert.ok(groupByKey(noQuotes.data, "runningTimers"));
    }

    const noProjects = await readCard(owner.client, tenantA, {
      enabledFeatureKeys: ALL_FEATURES.filter((key) => key !== "core_crm:projects"),
    });
    assert.equal(noProjects.ok, true, JSON.stringify(noProjects));
    if (noProjects.ok) {
      assert.equal(groupByKey(noProjects.data, "tasksDue"), undefined);
      assert.equal(groupByKey(noProjects.data, "runningTimers"), undefined);
      assert.ok(groupByKey(noProjects.data, "lateInvoices"));
      assert.ok(groupByKey(noProjects.data, "leadsToAnswer"));
    }

    const noTasks = await readCard(owner.client, tenantA, {
      enabledFeatureKeys: ALL_FEATURES.filter((key) => key !== "core_crm:tasks"),
    });
    assert.equal(noTasks.ok, true, JSON.stringify(noTasks));
    if (noTasks.ok) {
      assert.equal(groupByKey(noTasks.data, "tasksDue"), undefined);
      assert.ok(groupByKey(noTasks.data, "lateInvoices"));
      assert.ok(groupByKey(noTasks.data, "leadsToAnswer"));
      assert.ok(groupByKey(noTasks.data, "runningTimers"));
    }

    const noLeads = await readCard(owner.client, tenantA, {
      enabledFeatureKeys: ALL_FEATURES.filter((key) => key !== "core_crm:leads"),
    });
    assert.equal(noLeads.ok, true, JSON.stringify(noLeads));
    if (noLeads.ok) {
      assert.equal(groupByKey(noLeads.data, "leadsToAnswer"), undefined);
      assert.ok(groupByKey(noLeads.data, "lateInvoices"));
      assert.ok(groupByKey(noLeads.data, "tasksDue"));
      assert.ok(groupByKey(noLeads.data, "runningTimers"));
    }
  });

  test("the day follows the business time zone, not UTC", async () => {
    const manila = await readCard(owner.client, tenantA);
    const utc = await readCard(owner.client, tenantA, { timeZone: "UTC" });
    assert.equal(manila.ok, true, JSON.stringify(manila));
    assert.equal(utc.ok, true, JSON.stringify(utc));
    if (!manila.ok || !utc.ok) return;
    assert.equal(manila.data.today, MANILA_TODAY);
    assert.equal(utc.data.today, UTC_TODAY);
    assert.equal(groupByKey(manila.data, "lateInvoices").total, 5);
    assert.equal(groupByKey(utc.data, "lateInvoices").total, 4);
    assert.equal(groupByKey(manila.data, "tasksDue").total, 5);
    assert.equal(groupByKey(utc.data, "tasksDue").total, 4);
    const manilaStaff = await readCard(staff.client, tenantA, {
      userId: staff.userId,
      role: "client_user",
      timeZone: "Asia/Manila",
    });
    const utcStaff = await readCard(staff.client, tenantA, {
      userId: staff.userId,
      role: "client_user",
      timeZone: "UTC",
    });
    assert.equal(manilaStaff.ok, true, JSON.stringify(manilaStaff));
    assert.equal(utcStaff.ok, true, JSON.stringify(utcStaff));
    if (manilaStaff.ok && utcStaff.ok) {
      assert.equal(
        groupByKey(manilaStaff.data, "tasksDue").rows.some((row) => row.id === task5),
        true,
      );
      assert.equal(
        groupByKey(manilaStaff.data, "tasksDue").rows.find((row) => row.id === task5)?.detail,
        "Website rebuild · due today",
      );
      assert.equal(
        groupByKey(utcStaff.data, "tasksDue").rows.some((row) => row.id === task5),
        false,
      );
      assert.equal(groupByKey(utcStaff.data, "tasksDue").total, 1);
    }
  });

  test("the shared task reader still returns every open task when no new filter is set", async () => {
    const all = await listTasks(owner.client, tenantA);
    assert.equal(all.ok, true, JSON.stringify(all));
    if (all.ok) {
      assert.equal(all.data.total, 6, "five due-now tasks and one future task for this business");
      const onlyStaffDue = await listTasks(owner.client, tenantA, {
        ownerId: staff.userId,
        dueOnOrBefore: MANILA_TODAY,
      });
      assert.equal(onlyStaffDue.ok, true);
      if (onlyStaffDue.ok) assert.equal(onlyStaffDue.data.total, 2);
    }
  });
}
