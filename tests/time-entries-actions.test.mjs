import { beforeEach, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({
  revalidatePath: (path, type) => revalidated.push(type ? `${path}:${type}` : path),
  revalidateTag: () => {},
}));
mock.module("@/lib/errors/log", () => ({
  failAction: async (error) => error?.message ?? "failed",
}));

let currentSession;
let featureCalls = [];
let featureEnabled = true;
let revalidated = [];
let serverClient;
let store;
let idSeq = 0;

mock.module("@/lib/auth/session", () => ({
  getClientSession: async () => currentSession,
}));
mock.module("@/lib/auth/modules", () => ({
  requireFeatureEnabled: async (...args) => {
    featureCalls.push(args);
    if (!featureEnabled) throw new Error("NEXT_NOT_FOUND");
  },
}));
mock.module("@/lib/supabase/server", () => ({
  getServerSupabase: async () => serverClient,
}));

const {
  deleteTimeEntryAction,
  loadProjectTimeAction,
  logTimeAction,
  startTimerAction,
  stopTimerAction,
} = await import("@/app/(client)/time/actions");
const { TIME_REFUSED } = await import("@/lib/time-entries");

const TENANT_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TENANT_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER_1 = "11111111-1111-4111-8111-111111111111";
const USER_2 = "22222222-2222-4222-8222-222222222222";
const PROJECT_1 = "aaaaaaaa-0001-4000-8000-000000000001";
const TASK_1 = "aaaaaaaa-0002-4000-8000-000000000001";
const TASK_2 = "aaaaaaaa-0002-4000-8000-000000000002";
const FOREIGN_PROJECT = "bbbbbbbb-0001-4000-8000-000000000001";
const FOREIGN_TASK = "bbbbbbbb-0002-4000-8000-000000000001";
const CONTACT_1 = "aaaaaaaa-0003-4000-8000-000000000001";
const COMPANY_1 = "aaaaaaaa-0004-4000-8000-000000000001";
const FOREIGN_CONTACT = "bbbbbbbb-0003-4000-8000-000000000001";
const FOREIGN_COMPANY = "bbbbbbbb-0004-4000-8000-000000000001";
const ENTRY_OTHER = "aaaaaaaa-0005-4000-8000-000000000001";
const ENTRY_MINE = "aaaaaaaa-0005-4000-8000-000000000002";
const ENTRY_OWN = "aaaaaaaa-0005-4000-8000-000000000003";
const ENTRY_OTHER_STAFF = "aaaaaaaa-0005-4000-8000-000000000004";
const ENTRY_FOREIGN = "aaaaaaaa-0005-4000-8000-000000000005";

function sessionFor(userId, role = "client_user", tenantId = TENANT_A) {
  return {
    ok: true,
    data: {
      userId,
      email: `${userId}@example.test`,
      role,
      tenant: { id: tenantId, timezone: "Asia/Manila" },
      profile: { id: userId, full_name: "Test Person", email: `${userId}@example.test` },
      businesses: [],
    },
  };
}

function makeStore() {
  return {
    tasks: [
      { id: TASK_1, tenant_id: TENANT_A, title: "Landing page", project_id: PROJECT_1, contact_id: CONTACT_1, company_id: COMPANY_1 },
      { id: TASK_2, tenant_id: TENANT_A, title: "Price list", project_id: PROJECT_1, contact_id: CONTACT_1, company_id: COMPANY_1 },
      { id: FOREIGN_TASK, tenant_id: TENANT_B, title: "Their task", project_id: FOREIGN_PROJECT, contact_id: null, company_id: null },
    ],
    projects: [
      { id: PROJECT_1, tenant_id: TENANT_A, contact_id: CONTACT_1, company_id: COMPANY_1 },
      { id: FOREIGN_PROJECT, tenant_id: TENANT_B, contact_id: null, company_id: null },
    ],
    contacts: [
      { id: CONTACT_1, tenant_id: TENANT_A },
      { id: FOREIGN_CONTACT, tenant_id: TENANT_B },
    ],
    companies: [
      { id: COMPANY_1, tenant_id: TENANT_A },
      { id: FOREIGN_COMPANY, tenant_id: TENANT_B },
    ],
    members: [
      { tenant_id: TENANT_A, user_id: USER_1, suspended_at: null },
      { tenant_id: TENANT_A, user_id: USER_2, suspended_at: null },
      { tenant_id: TENANT_B, user_id: USER_1, suspended_at: null },
    ],
    time_entries: [],
  };
}

function matches(row, filters) {
  return filters.every(([kind, column, value]) => {
    if (kind === "is") return (row[column] ?? null) === value;
    return row[column] === value;
  });
}

async function execute(q) {
  const db = store;
  const rows = db[q.table] ?? [];

  if (q.action === "select") {
    let found = rows.filter((row) => matches(row, q.filters)).map((row) => ({ ...row }));
    if (q.table === "tasks") {
      found = found.map((row) => {
        const project = db.projects.find((item) => item.id === row.project_id && item.tenant_id === row.tenant_id) ?? null;
        return {
          ...row,
          project: project ? { contact_id: project.contact_id, company_id: project.company_id } : null,
        };
      });
    }
    if (q.table === "time_entries" && String(q.selectCols ?? "").includes("task:tasks")) {
      found = found.map((row) => {
        const task = db.tasks.find((item) => item.id === row.task_id && item.tenant_id === row.tenant_id) ?? null;
        return { ...row, task: task ? { title: task.title } : null };
      });
    }
    if (q.limit != null) found = found.slice(0, q.limit);
    return { data: found, error: null };
  }

  if (q.action === "insert") {
    const list = Array.isArray(q.payload) ? q.payload : [q.payload];
    const inserted = [];
    for (const payload of list) {
      if (q.table === "time_entries") {
        if (payload.project_id && !db.projects.some((p) => p.id === payload.project_id && p.tenant_id === payload.tenant_id)) {
          return { data: null, error: { message: "That project is not in this business.", code: "P0001" } };
        }
        if (payload.task_id) {
          const task = db.tasks.find((t) => t.id === payload.task_id && t.tenant_id === payload.tenant_id);
          if (!task) return { data: null, error: { message: "That task is not in this business.", code: "P0001" } };
          if (payload.project_id && task.project_id && task.project_id !== payload.project_id) {
            return { data: null, error: { message: "That task is not in this project.", code: "P0001" } };
          }
        }
        if (payload.contact_id && !db.contacts.some((c) => c.id === payload.contact_id && c.tenant_id === payload.tenant_id)) {
          return { data: null, error: { message: "That person is not in this business.", code: "P0001" } };
        }
        if (payload.company_id && !db.companies.some((c) => c.id === payload.company_id && c.tenant_id === payload.tenant_id)) {
          return { data: null, error: { message: "That company is not in this business.", code: "P0001" } };
        }
        if (payload.created_by && !db.members.some((m) => m.tenant_id === payload.tenant_id && m.user_id === payload.created_by && m.suspended_at === null)) {
          return { data: null, error: { message: "Select an active member of this business.", code: "P0001" } };
        }
        if (payload.minutes === null && payload.created_by) {
          const already = db.time_entries.some(
            (e) => e.tenant_id === payload.tenant_id && e.created_by === payload.created_by && e.minutes === null,
          );
          if (already) {
            return { data: null, error: { message: "duplicate key value violates unique constraint", code: "23505" } };
          }
        }
      }
      const now = new Date().toISOString();
      const row = {
        id: `00000000-0000-4000-8000-${String(++idSeq).padStart(12, "0")}`,
        created_at: now,
        updated_at: now,
        ...payload,
      };
      rows.push(row);
      inserted.push({ ...row });
    }
    return { data: inserted, error: null };
  }

  if (q.action === "update") {
    const changed = [];
    for (const row of rows) {
      if (!matches(row, q.filters)) continue;
      Object.assign(row, q.payload, { updated_at: new Date().toISOString() });
      changed.push({ ...row });
    }
    return { data: changed, error: null };
  }

  if (q.action === "delete") {
    const removed = [];
    for (let index = rows.length - 1; index >= 0; index -= 1) {
      if (!matches(rows[index], q.filters)) continue;
      removed.push({ ...rows[index] });
      rows.splice(index, 1);
    }
    return { data: removed, error: null };
  }

  return { data: [], error: null };
}

function makeClient() {
  return {
    from(table) {
      const q = {
        table,
        action: "select",
        payload: null,
        selectCols: "",
        filters: [],
        limit: null,
      };
      const api = {
        select(cols) {
          if (q.action === "select") q.selectCols = cols;
          else q.returnCols = cols;
          return api;
        },
        insert(payload) {
          q.action = "insert";
          q.payload = payload;
          return api;
        },
        update(payload) {
          q.action = "update";
          q.payload = payload;
          return api;
        },
        delete() {
          q.action = "delete";
          return api;
        },
        eq(column, value) {
          q.filters.push(["eq", column, value]);
          return api;
        },
        is(column, value) {
          q.filters.push(["is", column, value]);
          return api;
        },
        order() {
          return api;
        },
        limit(value) {
          q.limit = value;
          return api;
        },
        range() {
          return api;
        },
        maybeSingle() {
          return execute(q).then((result) => ({
            ...result,
            data: Array.isArray(result.data) ? result.data[0] ?? null : result.data,
          }));
        },
        single() {
          return execute(q).then((result) => ({
            ...result,
            data: Array.isArray(result.data) ? result.data[0] ?? null : result.data,
          }));
        },
        then(resolve, reject) {
          return execute(q).then(resolve, reject);
        },
      };
      return api;
    },
    async rpc(name, args) {
      if (name === "time_entries_project_page") {
        if (args.p_project === FOREIGN_PROJECT) {
          return { data: null, error: { message: "That project is not in this business.", code: "P0001" } };
        }
        return {
          data: { total_minutes: 0, week_minutes: 0, has_more: false, entries: [], running: null },
          error: null,
        };
      }
      if (name === "time_entries_task_summary") {
        return { data: { total_minutes: 0, running: null }, error: null };
      }
      return { data: null, error: { message: "unknown rpc", code: "P0001" } };
    },
  };
}

beforeEach(() => {
  store = makeStore();
  serverClient = makeClient();
  currentSession = sessionFor(USER_1);
  featureCalls = [];
  featureEnabled = true;
  revalidated = [];
  idSeq = 0;
});

test("every time action checks the projects feature and takes the business from the session", async () => {
  const result = await logTimeAction({
    projectId: PROJECT_1,
    tenantId: TENANT_B,
    duration: "1h 30m",
    spentOn: "2026-12-21",
    note: "Build page",
  });
  assert.equal(result.error, null);
  assert.deepEqual(featureCalls[0], [TENANT_A, "core_crm", "projects"]);
  const row = store.time_entries[0];
  assert.equal(row.tenant_id, TENANT_A);
  assert.equal(row.project_id, PROJECT_1);
  assert.equal(row.contact_id, CONTACT_1);
  assert.equal(row.company_id, COMPANY_1);
  assert.equal(row.created_by, USER_1);
  assert.equal(row.minutes, 90);
  assert.equal(row.spent_on, "2026-12-21");
  assert.equal(row.note, "Build page");
});

test("log time refuses bad duration, bad date and foreign project, task, person or company", async () => {
  const base = { projectId: PROJECT_1, duration: "1h", spentOn: "2026-12-21" };
  assert.equal((await logTimeAction({ ...base, duration: "" })).error, TIME_REFUSED.durationEmpty);
  assert.equal((await logTimeAction({ ...base, duration: "soon" })).error, TIME_REFUSED.durationFormat);
  assert.equal((await logTimeAction({ ...base, duration: "25h" })).error, TIME_REFUSED.durationRange);
  assert.equal((await logTimeAction({ ...base, spentOn: "2026-02-30" })).error, TIME_REFUSED.date);
  assert.equal((await logTimeAction({ ...base, projectId: FOREIGN_PROJECT })).error, TIME_REFUSED.project);
  assert.equal((await logTimeAction({ ...base, projectId: null, taskId: FOREIGN_TASK })).error, TIME_REFUSED.task);
  assert.equal((await logTimeAction({ ...base, contactId: FOREIGN_CONTACT })).error, TIME_REFUSED.contact);
  assert.equal((await logTimeAction({ ...base, companyId: FOREIGN_COMPANY })).error, TIME_REFUSED.company);
  assert.equal(
    (await logTimeAction({ ...base, taskId: TASK_1, projectId: FOREIGN_PROJECT })).error,
    TIME_REFUSED.taskProject,
  );
  assert.equal(store.time_entries.length, 0);
});

test("one running timer per person: a second start asks first, then replaces the first", async () => {
  const first = await startTimerAction({ taskId: TASK_1 });
  assert.equal(first.error, null);
  assert.equal(store.time_entries.length, 1);
  assert.equal(store.time_entries[0].minutes, null);
  assert.equal(store.time_entries[0].task_id, TASK_1);
  assert.ok(store.time_entries[0].started_at);

  const ask = await startTimerAction({ taskId: TASK_2 });
  assert.equal(ask.error, "You are already timing Landing page. Stop it and start this one?");
  assert.equal(ask.needsConfirm, true);
  assert.equal(ask.runningTaskTitle, "Landing page");
  assert.equal(store.time_entries.filter((entry) => entry.minutes === null).length, 1);

  const replace = await startTimerAction({ taskId: TASK_2, stopExisting: true });
  assert.equal(replace.error, null);
  assert.equal(store.time_entries.length, 2);
  assert.equal(store.time_entries[0].minutes, 1);
  assert.ok(store.time_entries[0].spent_on);
  assert.equal(store.time_entries[1].task_id, TASK_2);
  assert.equal(store.time_entries[1].minutes, null);
  assert.equal(store.time_entries.filter((entry) => entry.minutes === null).length, 1);
  assert.equal(store.time_entries.filter((entry) => entry.tenant_id === TENANT_A).length, 2);
});

test("start and stop refuse a foreign task and a timer owned by someone else", async () => {
  assert.equal((await startTimerAction({ taskId: FOREIGN_TASK })).error, TIME_REFUSED.task);
  assert.equal(store.time_entries.length, 0);

  store.time_entries.push({
    id: ENTRY_OTHER,
    tenant_id: TENANT_A,
    project_id: PROJECT_1,
    task_id: TASK_1,
    contact_id: CONTACT_1,
    company_id: COMPANY_1,
    note: null,
    minutes: null,
    spent_on: "2026-12-21",
    created_by: USER_2,
    started_at: new Date(Date.now() - 120_000).toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
  assert.equal((await stopTimerAction(ENTRY_OTHER)).error, TIME_REFUSED.ownTimer);
  assert.equal(store.time_entries[0].minutes, null);
});

test("stop writes the worked minutes and the business date, and refuses a second stop", async () => {
  store.time_entries.push({
    id: ENTRY_MINE,
    tenant_id: TENANT_A,
    project_id: PROJECT_1,
    task_id: TASK_1,
    contact_id: CONTACT_1,
    company_id: COMPANY_1,
    note: null,
    minutes: null,
    spent_on: "2026-12-20",
    created_by: USER_1,
    started_at: new Date(Date.now() - 125_000).toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
  const stopped = await stopTimerAction(ENTRY_MINE);
  assert.equal(stopped.error, null);
  assert.equal(stopped.minutes, 2);
  assert.match(stopped.spentOn ?? "", /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(store.time_entries[0].minutes, 2);
  assert.equal(store.time_entries[0].spent_on, stopped.spentOn);
  const again = await stopTimerAction(ENTRY_MINE);
  assert.equal(again.error, TIME_REFUSED.alreadyStopped);
});

test("delete: own entry yes, another staff no, owner yes, foreign entry no", async () => {
  const add = (id, createdBy, tenantId = TENANT_A) => {
    store.time_entries.push({
      id,
      tenant_id: tenantId,
      project_id: tenantId === TENANT_A ? PROJECT_1 : FOREIGN_PROJECT,
      task_id: null,
      contact_id: null,
      company_id: null,
      note: null,
      minutes: 30,
      spent_on: "2026-12-21",
      created_by: createdBy,
      started_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
  };
  add(ENTRY_OWN, USER_1);
  add(ENTRY_OTHER_STAFF, USER_2);
  add(ENTRY_FOREIGN, USER_2, TENANT_B);

  assert.equal((await deleteTimeEntryAction(ENTRY_OWN)).error, null);
  assert.equal(store.time_entries.some((e) => e.id === ENTRY_OWN), false);

  assert.equal((await deleteTimeEntryAction(ENTRY_OTHER_STAFF)).error, TIME_REFUSED.ownDelete);
  assert.equal(store.time_entries.some((e) => e.id === ENTRY_OTHER_STAFF), true);

  assert.equal((await deleteTimeEntryAction(ENTRY_FOREIGN)).error, TIME_REFUSED.entry);
  currentSession = sessionFor(USER_2, "client_admin");
  assert.equal((await deleteTimeEntryAction(ENTRY_OTHER_STAFF)).error, null);
  assert.equal(store.time_entries.some((e) => e.id === ENTRY_OTHER_STAFF), false);
});

test("show more reads the next page and refuses a foreign project", async () => {
  const more = await loadProjectTimeAction(PROJECT_1, 20);
  assert.equal(more.error, null);
  assert.deepEqual(more.entries, []);
  assert.equal(more.hasMore, false);
  assert.deepEqual(featureCalls[0], [TENANT_A, "core_crm", "projects"]);
  const foreign = await loadProjectTimeAction(FOREIGN_PROJECT, 20);
  assert.equal(foreign.error, TIME_REFUSED.project);
});

test("time actions refuse when the projects feature is off", async () => {
  featureEnabled = false;
  await assert.rejects(() =>
    logTimeAction({ projectId: PROJECT_1, duration: "1h", spentOn: "2026-12-21" }),
  );
  assert.equal(store.time_entries.length, 0);
});

test("the task list hides its time dialogs when the projects feature is off", () => {
  const list = readFileSync("components/client/tasks/TaskList.tsx", "utf8");
  assert.match(list, /\{showTime \? timer\.confirmDialog : null\}/);
  assert.match(list, /\{showTime \? \(\s*<LogTimeDialog/);
  assert.match(list, /const showTime = canTrackTime && canWrite;/);
});

test("time writes refresh every surface, including a replaced timer's old task and project", async () => {
  const all = ["/tasks", "/projects", "/dashboard", "/reports", "/contacts/[id]:page"];

  const logged = await logTimeAction({ projectId: PROJECT_1, duration: "1h", spentOn: "2026-12-22" });
  assert.equal(logged.error, null);
  for (const path of all) assert.ok(revalidated.includes(path), `log refreshes ${path}`);
  assert.ok(revalidated.includes(`/projects/${PROJECT_1}`));

  revalidated = [];
  store = makeStore();
  store.time_entries.push({
    id: ENTRY_OWN,
    tenant_id: TENANT_A,
    project_id: PROJECT_1,
    task_id: TASK_1,
    contact_id: CONTACT_1,
    company_id: COMPANY_1,
    note: null,
    minutes: 30,
    spent_on: "2026-12-22",
    created_by: USER_1,
    started_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
  const deleted = await deleteTimeEntryAction(ENTRY_OWN);
  assert.equal(deleted.error, null);
  for (const path of all) assert.ok(revalidated.includes(path), `delete refreshes ${path}`);
  assert.ok(revalidated.includes(`/tasks/${TASK_1}`));

  revalidated = [];
  store = makeStore();
  store.time_entries.push({
    id: ENTRY_MINE,
    tenant_id: TENANT_A,
    project_id: PROJECT_1,
    task_id: TASK_1,
    contact_id: CONTACT_1,
    company_id: COMPANY_1,
    note: null,
    minutes: null,
    spent_on: "2026-12-22",
    created_by: USER_1,
    started_at: new Date(Date.now() - 120_000).toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
  const replaced = await startTimerAction({ taskId: TASK_2, stopExisting: true });
  assert.equal(replaced.error, null);
  assert.ok(revalidated.includes(`/tasks/${TASK_1}`), "the stopped timer's task refreshes");
  assert.ok(revalidated.includes(`/projects/${PROJECT_1}`));
  assert.ok(revalidated.includes(`/tasks/${TASK_2}`));
  for (const path of all) assert.ok(revalidated.includes(path), `start refreshes ${path}`);
});
