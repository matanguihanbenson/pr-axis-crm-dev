import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * One place for what to do today. A business reads only its own tasks, a task
 * points at one person, company or deal, a done task leaves the open list, and
 * neither another business nor an admin reads a tenant's tasks.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP tasks test: Supabase environment is not set.");
} else {
  const {
    createTask,
    groupTasks,
    listTasks,
    setTaskDone,
    taskDueWords,
    taskGroup,
    taskTarget,
    TASK_EMPTY,
  } = await import("@/lib/db/tasks");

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
  let adminClient;
  let personA;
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
        business_name: `Tasks QA ${label} ${stamp}`,
        slug: `tasks-qa-${label}-${stamp}`,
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
    const email = `tasks-${label}-${stamp}@example.com`;
    const password = `Tasks-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    if (tenantId) {
      const member = await service
        .from("tenant_members")
        .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
      assert.equal(member.error, null, String(member.error));
      const profile = await service
        .from("profiles")
        .update({ tenant_id: tenantId, active_tenant_id: tenantId })
        .eq("id", created.data.user.id);
      assert.equal(profile.error, null, String(profile.error));
    } else {
      const profile = await service
        .from("profiles")
        .update({ role: "praxis_admin" })
        .eq("id", created.data.user.id);
      assert.equal(profile.error, null, String(profile.error));
    }
    const signed = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await signed.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, String(signIn.error));
    return { client: signed, userId: created.data.user.id, email };
  }

  async function defaultStage(tenantId) {
    const { data: pipeline, error } = await service
      .from("pipelines")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("is_default", true)
      .single();
    assert.equal(error, null, String(error));
    const { data: stage, error: stageError } = await service
      .from("pipeline_stages")
      .select("id")
      .eq("pipeline_id", pipeline.id)
      .order("position")
      .limit(1)
      .single();
    assert.equal(stageError, null, String(stageError));
    return { pipelineId: pipeline.id, stageId: stage.id };
  }

  let ownerAId;
  let ownerBId;

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    const ownerA = await makeUser(tenantA, "a");
    const ownerB = await makeUser(tenantB, "b");
    const admin = await makeUser(null, "admin");
    clientA = ownerA.client;
    clientB = ownerB.client;
    adminClient = admin.client;
    ownerAId = ownerA.userId;
    ownerBId = ownerB.userId;

    const { data: company, error: companyError } = await service
      .from("companies")
      .insert({ tenant_id: tenantA, name: `Tasks Co ${stamp}` })
      .select("id")
      .single();
    assert.equal(companyError, null, String(companyError));
    companyA = company.id;

    const { data: person, error: personError } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantA,
        name: "Task Person A",
        phone: `+1668${String(stamp).slice(-6)}`,
        source: "manual",
        lifecycle: "lead",
        company_id: companyA,
      })
      .select("id")
      .single();
    assert.equal(personError, null, String(personError));
    personA = person.id;

    const { pipelineId, stageId } = await defaultStage(tenantA);
    const { data: deal, error: dealError } = await service
      .from("opportunities")
      .insert({
        tenant_id: tenantA,
        pipeline_id: pipelineId,
        stage_id: stageId,
        contact_id: personA,
        title: "Task Deal A",
        next_action: "Call back",
      })
      .select("id")
      .single();
    assert.equal(dealError, null, String(dealError));
    dealA = deal.id;
  });

  afterAll(async () => {
    if (clientA) await clientA.auth.signOut();
    if (clientB) await clientB.auth.signOut();
    if (adminClient) await adminClient.auth.signOut();
    for (const id of tenants) {
      await service.from("tasks").delete().eq("tenant_id", id);
      await service.from("opportunities").delete().eq("tenant_id", id);
      await service.from("contacts").delete().eq("tenant_id", id);
      await service.from("companies").delete().eq("tenant_id", id);
    }
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("a business reads only its own tasks", async () => {
    const mine = await createTask(clientA, tenantA, {
      title: "Ring the supplier",
      dueDate: day(1),
      owner: ownerAId,
    });
    assert.equal(mine.ok, true, JSON.stringify(mine));

    const foreign = await service.from("tasks").insert({
      tenant_id: tenantB,
      title: "Another business task",
      due_date: day(1),
    });
    assert.equal(foreign.error, null, String(foreign.error));

    const listA = await listTasks(clientA, tenantA);
    assert.equal(listA.ok, true, JSON.stringify(listA));
    if (!listA.ok) return;
    assert.deepEqual(listA.data.rows.map((row) => row.title), ["Ring the supplier"]);

    const listB = await listTasks(clientB, tenantB);
    assert.equal(listB.ok, true, JSON.stringify(listB));
    if (!listB.ok) return;
    assert.deepEqual(listB.data.rows.map((row) => row.title), ["Another business task"]);
  });

  test("another business's task id reads nothing and cannot be marked done", async () => {
    const { data: foreign } = await service
      .from("tasks")
      .insert({ tenant_id: tenantB, title: "Closed door", due_date: day(2) })
      .select("id")
      .single();

    const read = await clientA.from("tasks").select("id").eq("id", foreign.id);
    assert.deepEqual(read.data, []);

    const marked = await setTaskDone(clientA, tenantA, foreign.id, true);
    assert.equal(marked.ok, false, "a cross-business mark is refused");

    const direct = await clientA
      .from("tasks")
      .update({ status: "done", done_at: new Date().toISOString() })
      .eq("id", foreign.id)
      .select("id");
    assert.deepEqual(direct.data, []);

    const { data: after } = await service
      .from("tasks")
      .select("status, done_at")
      .eq("id", foreign.id)
      .single();
    assert.equal(after.status, "open");
    assert.equal(after.done_at, null);

    // The owner of that business reads and marks its own task.
    const own = await clientB.from("tasks").select("id").eq("id", foreign.id);
    assert.equal(own.data?.length, 1);
  });

  test("a task with a contact, company and deal shows the right link for each", async () => {
    const personTask = await createTask(clientA, tenantA, {
      title: "Call the person",
      dueDate: day(0),
      contactId: personA,
    });
    assert.equal(personTask.ok, true, JSON.stringify(personTask));
    const companyTask = await createTask(clientA, tenantA, {
      title: "Visit the company",
      dueDate: day(0),
      companyId: companyA,
    });
    assert.equal(companyTask.ok, true, JSON.stringify(companyTask));
    const dealTask = await createTask(clientA, tenantA, {
      title: "Send the quote",
      dueDate: day(0),
      opportunityId: dealA,
    });
    assert.equal(dealTask.ok, true, JSON.stringify(dealTask));

    const all = await listTasks(clientA, tenantA);
    assert.equal(all.ok, true, JSON.stringify(all));
    if (!all.ok) return;
    const byTitle = new Map(all.data.rows.map((row) => [row.title, row]));

    assert.deepEqual(taskTarget(byTitle.get("Call the person")), {
      kind: "person",
      id: personA,
      label: "Task Person A",
      href: `/contacts/${personA}`,
    });
    assert.deepEqual(taskTarget(byTitle.get("Visit the company")), {
      kind: "company",
      id: companyA,
      label: `Tasks Co ${stamp}`,
      href: `/companies/${companyA}`,
    });
    assert.deepEqual(taskTarget(byTitle.get("Send the quote")), {
      kind: "deal",
      id: dealA,
      label: "Task Deal A",
      href: `/pipeline/${dealA}`,
    });

    // One row may carry all three; the deal is the one it shows.
    const every = await createTask(clientA, tenantA, {
      title: "Everything at once",
      dueDate: day(0),
      contactId: personA,
      companyId: companyA,
      opportunityId: dealA,
    });
    assert.equal(every.ok, true, JSON.stringify(every));
    const all2 = await listTasks(clientA, tenantA);
    if (!all2.ok) return;
    const everyRow = all2.data.rows.find((row) => row.title === "Everything at once");
    assert.equal(taskTarget(everyRow)?.kind, "deal");
  });

  test("an overdue task lands in Overdue with the right words and not in Today", () => {
    const today = "2026-12-14";
    const task = {
      id: "t1",
      title: "Late one",
      note: null,
      due_date: "2026-12-11",
      owner: null,
      status: "open",
      done_at: null,
      contact_id: null,
      company_id: null,
      opportunity_id: null,
      created_at: "",
      updated_at: "",
      contact: null,
      company: null,
      opportunity: null,
    };
    assert.equal(taskGroup(task, today), "overdue");
    assert.equal(taskDueWords(task, today), "3 days late");

    const groups = groupTasks([task], today);
    assert.deepEqual(groups.overdue.map((row) => row.id), ["t1"]);
    assert.deepEqual(groups.today, []);
    assert.deepEqual(groups.week, []);
    assert.deepEqual(groups.later, []);
    assert.deepEqual(groups.done, []);

    assert.deepEqual(TASK_EMPTY, {
      overdue: "No overdue tasks.",
      today: "No tasks due today.",
      week: "Nothing due this week.",
      later: "No tasks later.",
      done: "No done tasks.",
    });

    // Tomorrow and a later day keep their own words.
    assert.equal(taskDueWords({ ...task, due_date: "2026-12-15" }, today), "Tomorrow");
    assert.equal(taskDueWords({ ...task, due_date: "2026-12-20" }, today), "Due 20 Dec");
    assert.equal(taskDueWords({ ...task, due_date: "2026-12-14" }, today), "Due today");

    // Six days ahead is still this week; the seventh day is not.
    assert.equal(taskGroup({ ...task, due_date: "2026-12-20" }, today), "week");
    assert.equal(taskGroup({ ...task, due_date: "2026-12-21" }, today), "later");

    // A done task stays in Done, even when its due date is in the past.
    assert.equal(taskGroup({ ...task, status: "done" }, today), "done");
  });

  test("a task owner must be an active member of the same business", async () => {
    const foreignOwner = await createTask(clientA, tenantA, {
      title: "Foreign owner task",
      dueDate: day(1),
      owner: ownerBId,
    });
    assert.equal(foreignOwner.ok, false, "an owner from another business is refused");
    const { data: rows } = await service
      .from("tasks")
      .select("id")
      .eq("tenant_id", tenantA)
      .eq("title", "Foreign owner task");
    assert.deepEqual(rows, []);

    const ownOwner = await createTask(clientA, tenantA, {
      title: "Own owner task",
      dueDate: day(1),
      owner: ownerAId,
    });
    assert.equal(ownOwner.ok, true, JSON.stringify(ownOwner));
  });

  test("ticking a task sets status done and done_at and removes it from the open list", async () => {
    const made = await createTask(clientA, tenantA, {
      title: "Tick me",
      dueDate: day(3),
      owner: ownerAId,
    });
    assert.equal(made.ok, true, JSON.stringify(made));
    if (!made.ok) return;

    const before = await listTasks(clientA, tenantA);
    assert.equal(before.ok, true);
    if (!before.ok) return;
    assert.equal(before.data.rows.some((row) => row.id === made.data.id), true);

    const marked = await setTaskDone(clientA, tenantA, made.data.id, true);
    assert.equal(marked.ok, true, JSON.stringify(marked));

    const { data: row, error } = await service
      .from("tasks")
      .select("status, done_at")
      .eq("id", made.data.id)
      .single();
    assert.equal(error, null, String(error));
    assert.equal(row.status, "done");
    assert.equal(typeof row.done_at, "string");

    const after = await listTasks(clientA, tenantA);
    assert.equal(after.ok, true);
    if (!after.ok) return;
    assert.equal(after.data.rows.some((item) => item.id === made.data.id), false);

    const history = await listTasks(clientA, tenantA, { history: true });
    assert.equal(history.ok, true);
    assert.equal(history.data.rows[0].id, made.data.id);
    assert.ok(history.data.rows[0].done_at);

    // The opposite press puts it back.
    const reopened = await setTaskDone(clientA, tenantA, made.data.id, false);
    assert.equal(reopened.ok, true, JSON.stringify(reopened));
    const back = await listTasks(clientA, tenantA);
    if (!back.ok) return;
    assert.equal(back.data.rows.some((item) => item.id === made.data.id), true);
  });

  test("history paginates tied completion times, scoped to one person and business", async () => {
    const entries = Array.from({ length: 51 }, (_, i) => ({
      tenant_id: tenantA, contact_id: personA, title: `Archive ${i}`, due_date: day(1),
      status: "done", done_at: "2026-12-10T06:30:00Z",
    }));
    entries[50].done_at = "2026-12-11T06:30:00Z";
    const saved = await service.from("tasks").insert(entries).select("id");
    assert.equal(saved.error, null);
    const options = { personId: personA, history: true };
    const first = await listTasks(clientA, tenantA, options);
    const last = await listTasks(clientA, tenantA, { ...options, page: 2 });
    assert.equal(first.data.total, 51);
    assert.equal(first.data.rows.length, 50);
    assert.equal(first.data.rows[0].title, "Archive 50");
    assert.equal(last.data.rows.length, 1);
    const ids = [...first.data.rows, ...last.data.rows].map((row) => row.id);
    assert.deepEqual(ids.sort(), saved.data.map((row) => row.id).sort());
    const foreign = await listTasks(clientB, tenantB, options);
    assert.equal(foreign.data.total, 0);
  });

  test("the admin role reads no tenant tasks", async () => {
    const read = await adminClient.from("tasks").select("id, title");
    assert.equal(read.error, null, String(read.error));
    assert.equal((read.data ?? []).length, 0, `admin read ${read.data?.length ?? "no"} row(s)`);

    const { data: all } = await service.from("tasks").select("id").eq("tenant_id", tenantA);
    assert.equal((all ?? []).length > 0, true, "there are tenant rows to hide");

    const insert = await adminClient
      .from("tasks")
      .insert({ tenant_id: tenantA, title: "Admin made", due_date: day(1) })
      .select("id");
    assert.equal((insert.data ?? []).length, 0, `admin inserted ${insert.data?.length ?? "no"} row(s)`);

    const update = await adminClient
      .from("tasks")
      .update({ title: "Admin changed" })
      .eq("tenant_id", tenantA)
      .select("id");
    assert.equal((update.data ?? []).length, 0, `admin changed ${update.data?.length ?? "no"} row(s)`);

    // An owner still reads them, so the refusal above is not an empty database.
    const owner = await clientA.from("tasks").select("id").eq("tenant_id", tenantA);
    assert.equal((owner.data ?? []).length > 0, true);
  });

  test("history persists who created, assigned, edited, completed and reopened a task", async () => {
    const { getTask, editTask, listTaskHistory } = await import("@/lib/db/tasks");
    const created = await createTask(clientA, tenantA, {
      title: "Prepare brief", dueDate: day(0), owner: ownerAId, contactId: personA,
    });
    assert.equal(created.ok, true);
    const task = created.data;
    const logged = await clientA.from("task_history").select("*").eq("task_id", task.id).order("id");
    assert.equal(logged.error, null, logged.error?.message);
    assert.deepEqual(logged.data.map((e) => e.kind), ["created", "assigned"]);
    assert.ok(logged.data.every((e) => e.actor_id === ownerAId && e.actor_label && e.occurred_at));
    const colleague = await makeUser(tenantA, "colleague");
    const fields = { title: "Prepare revised brief", dueDate: day(3), note: "Internal notes", owner: colleague.userId, contactId: personA };
    const changed = await editTask(colleague.client, tenantA, task.id, task.updated_at, fields);
    assert.equal(changed.ok, true, JSON.stringify(changed));
    assert.equal((await editTask(clientA, tenantA, task.id, task.updated_at, fields)).ok, false);
    assert.equal((await setTaskDone(clientA, tenantA, task.id, true)).ok, true);
    assert.equal((await setTaskDone(clientA, tenantA, task.id, true)).ok, false);
    assert.equal((await setTaskDone(colleague.client, tenantA, task.id, false)).ok, true);
    const history = await listTaskHistory(clientA, tenantA, { taskId: task.id });
    assert.equal(history.ok, true, JSON.stringify(history));
    const rows = history.data.rows;
    assert.deepEqual(rows.map((e) => e.kind), ["reopened", "completed", "assigned", "edited", "assigned", "created"]);
    assert.deepEqual(rows.slice(0, 2).map((e) => e.actor_id), [colleague.userId, ownerAId]);
    assert.equal(rows[2].owner_label, colleague.email);
    assert.equal(rows[2].previous_owner_label, logged.data[1].owner_label);
    assert.ok(rows[3].changes.note);
    assert.equal(JSON.stringify(rows).includes(fields.note), false);
    assert.equal((await getTask(clientA, tenantA, task.id)).data.note, fields.note);
    assert.equal((await getTask(clientB, tenantB, task.id)).data, null);
    for (const client of [clientB, adminClient]) {
      const other = await client.from("task_history").select("id").eq("task_id", task.id);
      assert.deepEqual(other.data, []);
    }
    for (const request of [
      clientA.from("task_history").insert({ tenant_id: tenantA, task_id: task.id, kind: "created" }),
      clientA.from("task_history").update({ kind: "created" }).eq("task_id", task.id),
      clientA.from("task_history").delete().eq("task_id", task.id),
    ]) assert.equal((await request).error?.code, "42501");
    await colleague.client.auth.signOut();
  });

  test("task activity pages contain 50 newest events with stable ordering and no repeats", async () => {
    const { listTaskHistory } = await import("@/lib/db/tasks");
    const inserted = await service.from("tasks").insert(Array.from({ length: 51 }, (_, i) => ({
      tenant_id: tenantA,
      contact_id: personA,
      title: `History page ${i}`,
      due_date: day(2),
    }))).select("id");
    assert.equal(inserted.error, null, String(inserted.error));

    const [first, second, expected] = await Promise.all([
      listTaskHistory(clientA, tenantA, { personId: personA, page: 1 }),
      listTaskHistory(clientA, tenantA, { personId: personA, page: 2 }),
      clientA.from("task_history").select("id,task_id")
        .eq("tenant_id", tenantA)
        .order("occurred_at", { ascending: false })
        .order("id", { ascending: false })
        .range(0, 99),
    ]);
    assert.equal(first.ok, true, JSON.stringify(first));
    assert.equal(second.ok, true, JSON.stringify(second));
    assert.equal(expected.error, null, String(expected.error));
    assert.equal(first.data.rows.length, 50);
    assert.equal(second.data.rows.length, 50);
    const actualIds = [...first.data.rows, ...second.data.rows].map((event) => event.id);
    assert.deepEqual(actualIds, expected.data.map((event) => event.id));
    assert.equal(new Set(actualIds).size, actualIds.length);
    const visibleTaskIds = new Set([...first.data.rows, ...second.data.rows].map((event) => event.task_id));
    assert.ok(inserted.data.every((task) => visibleTaskIds.has(task.id)));
  });
}
