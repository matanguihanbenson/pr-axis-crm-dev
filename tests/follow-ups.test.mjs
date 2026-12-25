import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * One page for every open task. The groups run Overdue, Today, This week,
 * Later and No due date; the due words read like a person says them; the owner
 * and search live in the address; a business reads only its own open tasks.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP follow-ups test: Supabase environment is not set.");
} else {
  const {
    FOLLOW_UP_GROUPS,
    FOLLOW_UP_EMPTY,
    FOLLOW_UP_SUMMARY,
    addFollowUpDays,
    followUpDueWords,
    followUpGroup,
    followUpHref,
    groupFollowUps,
  } = await import("@/lib/follow-ups");
  const { listFollowUps } = await import("@/lib/db/follow-ups");
  const { createTask, setTaskDone, snoozeTask } = await import("@/lib/db/tasks");
  const { buildNav, getModule } = await import("@/lib/modules");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const tenants = [];
  const users = [];
  let tenantA;
  let tenantB;
  let clientA;
  let clientB;
  let personA;
  let ownerAId;
  let companyA;
  let dealA;

  const day = (offset) => {
    const at = new Date();
    at.setUTCDate(at.getUTCDate() + offset);
    return at.toISOString().slice(0, 10);
  };

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Follow-ups QA ${label} ${stamp}`,
        slug: `follow-ups-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function makeUser(tenantId, label) {
    const email = `follow-ups-${label}-${stamp}@example.com`;
    const password = `Follow-ups-${stamp}`;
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

  async function defaultStage(tenantId) {
    const { data: pipeline } = await service
      .from("pipelines")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("is_default", true)
      .single();
    const { data: stage } = await service
      .from("pipeline_stages")
      .select("id,name")
      .eq("pipeline_id", pipeline.id)
      .order("position")
      .limit(1)
      .single();
    return { pipelineId: pipeline.id, stageId: stage.id, stageName: stage.name };
  }

  let stageName;

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    const ownerA = await makeUser(tenantA, "a");
    const ownerB = await makeUser(tenantB, "b");
    clientA = ownerA.client;
    clientB = ownerB.client;
    ownerAId = ownerA.userId;

    const { data: company, error: companyError } = await service
      .from("companies")
      .insert({ tenant_id: tenantA, name: `Follow-ups Co ${stamp}` })
      .select("id")
      .single();
    assert.equal(companyError, null, String(companyError));
    companyA = company.id;

    const { data: person, error: personError } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantA,
        name: "Follow-up Person",
        phone: `+1678${String(stamp).slice(-6)}`,
        source: "manual",
        lifecycle: "lead",
        company_id: companyA,
      })
      .select("id")
      .single();
    assert.equal(personError, null, String(personError));
    personA = person.id;

    const stage = await defaultStage(tenantA);
    stageName = stage.stageName;
    const { data: deal, error: dealError } = await service
      .from("opportunities")
      .insert({
        tenant_id: tenantA,
        pipeline_id: stage.pipelineId,
        stage_id: stage.stageId,
        contact_id: personA,
        title: "Follow-up Deal",
        next_action: "Call back",
      })
      .select("id")
      .single();
    assert.equal(dealError, null, String(dealError));
    dealA = deal.id;

    const { error: foreignError } = await service.from("tasks").insert([
      { tenant_id: tenantB, title: "Another business follow-up", due_date: day(-2) },
    ]);
    assert.equal(foreignError, null, String(foreignError));

    const overdue = await createTask(clientA, tenantA, { title: "Late quote", dueDate: day(-3), contactId: personA });
    assert.equal(overdue.ok, true, JSON.stringify(overdue));
    const today = await createTask(clientA, tenantA, { title: "Call the plumber", dueDate: day(0), owner: ownerA.userId });
    assert.equal(today.ok, true, JSON.stringify(today));
    const week = await createTask(clientA, tenantA, { title: "Send the invoice", dueDate: day(3), companyId: companyA });
    assert.equal(week.ok, true, JSON.stringify(week));
    const later = await createTask(clientA, tenantA, { title: "Plan the job", dueDate: day(20), opportunityId: dealA });
    assert.equal(later.ok, true, JSON.stringify(later));
    const done = await createTask(clientA, tenantA, { title: "Old work", dueDate: day(-1) });
    assert.equal(done.ok, true, JSON.stringify(done));
    assert.equal((await setTaskDone(clientA, tenantA, done.data.id, true)).ok, true);
  });

  afterAll(async () => {
    if (clientA) await clientA.auth.signOut();
    if (clientB) await clientB.auth.signOut();
    for (const id of tenants) {
      await service.from("tasks").delete().eq("tenant_id", id);
      await service.from("opportunities").delete().eq("tenant_id", id);
      await service.from("contacts").delete().eq("tenant_id", id);
      await service.from("companies").delete().eq("tenant_id", id);
    }
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("the groups run in one order and each row lands in one group", () => {
    const today = "2026-12-14";
    assert.deepEqual(
      FOLLOW_UP_GROUPS.map((group) => group.label),
      ["Overdue", "Today", "This week", "Later", "No due date"],
    );
    const rows = [
      { id: "late", due_date: "2026-12-11" },
      { id: "today", due_date: "2026-12-14" },
      { id: "week", due_date: "2026-12-20" },
      { id: "later", due_date: "2026-12-21" },
      { id: "none", due_date: null },
    ];
    const groups = groupFollowUps(rows, today);
    assert.deepEqual(groups.overdue.map((row) => row.id), ["late"]);
    assert.deepEqual(groups.today.map((row) => row.id), ["today"]);
    assert.deepEqual(groups.week.map((row) => row.id), ["week"]);
    assert.deepEqual(groups.later.map((row) => row.id), ["later"]);
    assert.deepEqual(groups.none.map((row) => row.id), ["none"]);
    assert.equal(followUpGroup("2026-12-20", today), "week");
    assert.equal(followUpGroup("2026-12-21", today), "later");
    assert.equal(followUpGroup(null, today), "none");
  });

  test("the due words read like a person says them", () => {
    const today = "2026-12-20";
    assert.equal(followUpDueWords("2026-12-20", today), "Today");
    assert.equal(followUpDueWords("2026-12-19", today), "1 day late");
    assert.equal(followUpDueWords("2026-12-17", today), "3 days late");
    assert.equal(followUpDueWords("2026-12-25", today), "Fri 25 Dec");
    assert.equal(followUpDueWords(null, today), "No due date");
    assert.equal(addFollowUpDays("2026-12-20", 1), "2026-12-21");
    assert.equal(addFollowUpDays("2026-12-31", 1), "2027-01-01");
    assert.equal(FOLLOW_UP_SUMMARY.open(6, 2), "6 open, 2 overdue.");
    assert.equal(FOLLOW_UP_EMPTY.page, "No follow-ups yet.");
  });

  test("the owner, the due filter and the search stay in the address and the empty parts drop out", () => {
    assert.equal(followUpHref({}), "/follow-ups");
    assert.equal(followUpHref({ owner: "me" }), "/follow-ups?owner=me");
    assert.equal(followUpHref({ due: "today" }), "/follow-ups?due=today");
    assert.equal(followUpHref({ q: " plumber " }), "/follow-ups?q=plumber");
    assert.equal(followUpHref({ q: "co", owner: "me" }), "/follow-ups?q=co&owner=me");
    assert.equal(followUpHref({ q: "co", owner: "me", due: "today" }), "/follow-ups?q=co&owner=me&due=today");
    assert.equal(followUpHref({ q: "   " }), "/follow-ups");
  });

  test("the menu shows Follow-ups for a business with Tasks, and hides it when Tasks is off", () => {
    const route = getModule("core_crm").routes.find((item) => item.href === "/follow-ups");
    assert.equal(route?.label, "Follow-ups");
    assert.equal(route?.featureId, "tasks");
    const on = buildNav(["core_crm"], ["core_crm:tasks", "core_crm:pipeline"]);
    assert.ok(on.some((item) => item.href === "/follow-ups"));
    const off = buildNav(["core_crm"], ["core_crm:pipeline"]);
    assert.equal(off.some((item) => item.href === "/follow-ups"), false);
  });

  test("a business reads only its own open tasks, grouped with the real counts", async () => {
    const today = day(0);
    const mine = await listFollowUps(clientA, tenantA, { today });
    assert.equal(mine.ok, true, JSON.stringify(mine));
    if (!mine.ok) return;
    assert.equal(mine.data.total, 4);
    assert.equal(mine.data.overdue, 1);
    const titles = mine.data.rows.map((row) => row.title);
    assert.equal(titles.includes("Another business follow-up"), false);
    assert.equal(titles.includes("Old work"), false);

    const groups = groupFollowUps(mine.data.rows, today);
    assert.deepEqual(groups.overdue.map((row) => row.title), ["Late quote"]);
    assert.deepEqual(groups.today.map((row) => row.title), ["Call the plumber"]);
    assert.deepEqual(groups.week.map((row) => row.title), ["Send the invoice"]);
    assert.deepEqual(groups.later.map((row) => row.title), ["Plan the job"]);

    const dealRow = mine.data.rows.find((row) => row.title === "Plan the job");
    assert.equal(dealRow.opportunity.id, dealA);
    assert.equal(dealRow.stage, stageName);
    assert.equal(mine.data.rows.find((row) => row.title === "Late quote").contact.id, personA);
    assert.equal(mine.data.rows.find((row) => row.title === "Send the invoice").company.id, companyA);

    const other = await listFollowUps(clientB, tenantB, { today });
    assert.equal(other.ok, true, JSON.stringify(other));
    assert.deepEqual(other.data.rows.map((row) => row.title), ["Another business follow-up"]);
    assert.equal(other.data.total, 1);
  });

  test("one owner and the search narrow the list to the same business", async () => {
    const today = day(0);
    const me = await listFollowUps(clientA, tenantA, { today, ownerId: ownerAId });
    assert.equal(me.ok, true, JSON.stringify(me));
    assert.deepEqual(me.data.rows.map((row) => row.title), ["Call the plumber"]);

    const dueToday = await listFollowUps(clientA, tenantA, { today, due: "today" });
    assert.equal(dueToday.ok, true, JSON.stringify(dueToday));
    assert.deepEqual(
      dueToday.data.rows.map((row) => row.title),
      ["Late quote", "Call the plumber"],
      "due=today keeps tasks due today or late and leaves out later tasks",
    );
    assert.equal(dueToday.data.total, 2);

    const byPerson = await listFollowUps(clientA, tenantA, { today, search: "Follow-up Person" });
    assert.equal(byPerson.ok, true, JSON.stringify(byPerson));
    assert.deepEqual(byPerson.data.rows.map((row) => row.title), ["Late quote"]);

    const byCompany = await listFollowUps(clientA, tenantA, { today, search: `Follow-ups Co ${stamp}` });
    assert.equal(byCompany.ok, true, JSON.stringify(byCompany));
    assert.deepEqual(byCompany.data.rows.map((row) => row.title), ["Send the invoice"]);

    const byTitle = await listFollowUps(clientA, tenantA, { today, search: "plumber" });
    assert.equal(byTitle.ok, true, JSON.stringify(byTitle));
    assert.deepEqual(byTitle.data.rows.map((row) => row.title), ["Call the plumber"]);

    const foreign = await listFollowUps(clientB, tenantB, { today, search: "plumber" });
    assert.equal(foreign.ok, true);
    assert.deepEqual(foreign.data.rows, []);
  });

  test("snooze moves an open task to tomorrow and refuses a done or foreign task", async () => {
    const made = await createTask(clientA, tenantA, { title: "Snooze me", dueDate: day(-1) });
    assert.equal(made.ok, true, JSON.stringify(made));
    const tomorrow = addFollowUpDays(day(0), 1);
    const moved = await snoozeTask(clientA, tenantA, made.data.id, tomorrow);
    assert.equal(moved.ok, true, JSON.stringify(moved));
    const { data } = await service.from("tasks").select("due_date, status").eq("id", made.data.id).single();
    assert.equal(data.due_date, tomorrow);
    assert.equal(data.status, "open");

    const doneTask = await createTask(clientA, tenantA, { title: "Done already", dueDate: day(-1) });
    assert.equal((await setTaskDone(clientA, tenantA, doneTask.data.id, true)).ok, true);
    assert.equal((await snoozeTask(clientA, tenantA, doneTask.data.id, tomorrow)).ok, false);

    const { data: foreign } = await service
      .from("tasks")
      .insert({ tenant_id: tenantB, title: "Not yours", due_date: day(-1) })
      .select("id")
      .single();
    assert.equal((await snoozeTask(clientA, tenantA, foreign.id, tomorrow)).ok, false);
    const { data: after } = await service.from("tasks").select("due_date").eq("id", foreign.id).single();
    assert.equal(after.due_date, day(-1));
  });
}
