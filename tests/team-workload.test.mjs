import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

/**
 * Team workload: the three counts, the busiest line, the single-member line,
 * staff visibility, link rules and tenant scope. No database is needed.
 */

const {
  TEAM_SINGLE_MEMBER_LINE,
  TEAM_WORK_LABELS,
  teamBusiestLine,
  teamWorkFor,
  teamWorkLinks,
  visibleTeamPeople,
} = await import("@/lib/db/team");
const { readTeamWork } = await import("@/lib/db/team-work");

const OWNER = {
  userId: "owner-1",
  name: "Maria",
  email: "maria@example.com",
  role: "client_admin",
  joinedAt: null,
};
const ANA = {
  userId: "staff-1",
  name: "Ana",
  email: "ana@example.com",
  role: "client_user",
  joinedAt: null,
};
const BEN = {
  userId: "staff-2",
  name: "Ben",
  email: "ben@example.com",
  role: "client_user",
  joinedAt: null,
};

const PEOPLE = [OWNER, ANA, BEN];

function filterValue(row, column) {
  if (column === "contact.lifecycle") return row.contact_lifecycle;
  if (column === "contact.deleted_at") return row.contact_deleted_at;
  return row[column];
}

class FakeQuery {
  constructor(table, data, calls) {
    this.table = table;
    this.data = data;
    this.calls = calls;
    this.filters = [];
    this.options = {};
  }

  select(columns, options = {}) {
    this.columns = columns;
    this.options = options;
    return this;
  }

  eq(column, value) {
    this.filters.push(["eq", column, value]);
    return this;
  }

  is(column, value) {
    this.filters.push(["is", column, value]);
    return this;
  }

  lt(column, value) {
    this.filters.push(["lt", column, value]);
    return this;
  }

  in(column, values) {
    this.filters.push(["in", column, values]);
    return this;
  }

  order() {
    return this;
  }

  matches(row) {
    return this.filters.every(([kind, column, value]) => {
      const actual = filterValue(row, column);
      if (kind === "eq") return actual === value;
      if (kind === "is") return actual === value;
      if (kind === "lt") return actual != null && actual < value;
      if (kind === "in") return Array.isArray(value) && value.includes(actual);
      return true;
    });
  }

  then(resolve, reject) {
    const rows = (this.data[this.table] ?? []).filter((row) => this.matches(row));
    if (this.table === "tasks" || this.table === "opportunities") {
      this.calls.push({
        table: this.table,
        filters: [...this.filters],
        head: this.options.head === true,
      });
    }
    const result = this.options.head
      ? { data: null, count: rows.length, error: null }
      : { data: rows, error: null };
    return Promise.resolve(result).then(resolve, reject);
  }
}

function fakeSupabase(data, calls = []) {
  return {
    calls,
    from(table) {
      return new FakeQuery(table, data, calls);
    },
  };
}

test("the three counts come from server counts held to the business and the person", async () => {
  const data = {
    pipelines: [{ id: "pipe-1", tenant_id: "tenant-1", archived_at: null }],
    pipeline_stages: [
      { id: "stage-open", pipeline_id: "pipe-1", is_won: false, is_lost: false },
      { id: "stage-won", pipeline_id: "pipe-1", is_won: true, is_lost: false },
    ],
    tasks: [
      { tenant_id: "tenant-1", owner: "staff-1", status: "open", due_date: "2026-12-19" },
      { tenant_id: "tenant-1", owner: "staff-1", status: "open", due_date: "2026-12-22" },
      { tenant_id: "tenant-1", owner: "staff-1", status: "done", due_date: "2026-12-18" },
      { tenant_id: "tenant-2", owner: "staff-1", status: "open", due_date: "2026-12-18" },
      { tenant_id: "tenant-1", owner: "staff-2", status: "open", due_date: "2026-12-21" },
    ],
    opportunities: [
      {
        tenant_id: "tenant-1",
        pipeline_id: "pipe-1",
        action_owner: "staff-1",
        closed_at: null,
        archived_at: null,
        deleted_at: null,
        stage_id: "stage-open",
        contact_lifecycle: "lead",
        contact_deleted_at: null,
      },
      {
        tenant_id: "tenant-1",
        pipeline_id: "pipe-1",
        action_owner: "staff-1",
        closed_at: "2026-12-10T00:00:00Z",
        archived_at: null,
        deleted_at: null,
        stage_id: "stage-open",
        contact_lifecycle: "lead",
        contact_deleted_at: null,
      },
      {
        tenant_id: "tenant-1",
        pipeline_id: "pipe-1",
        action_owner: "staff-1",
        closed_at: null,
        archived_at: null,
        deleted_at: null,
        stage_id: "stage-won",
        contact_lifecycle: "lead",
        contact_deleted_at: null,
      },
      {
        tenant_id: "tenant-2",
        pipeline_id: "pipe-1",
        action_owner: "staff-1",
        closed_at: null,
        archived_at: null,
        deleted_at: null,
        stage_id: "stage-open",
        contact_lifecycle: "lead",
        contact_deleted_at: null,
      },
      {
        tenant_id: "tenant-1",
        pipeline_id: "pipe-1",
        action_owner: "staff-2",
        closed_at: null,
        archived_at: null,
        deleted_at: null,
        stage_id: "stage-open",
        contact_lifecycle: "lead",
        contact_deleted_at: null,
      },
    ],
  };
  const calls = [];
  const result = await readTeamWork(
    fakeSupabase(data, calls),
    "tenant-1",
    "2026-12-20",
    [OWNER, ANA, BEN],
  );
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok) return;
  assert.deepEqual(result.data.work["staff-1"], {
    openTasks: 2,
    openDeals: 1,
    overdueTasks: 1,
  });
  assert.deepEqual(result.data.work["staff-2"], {
    openTasks: 1,
    openDeals: 1,
    overdueTasks: 0,
  });
  assert.deepEqual(result.data.work["owner-1"], {
    openTasks: 0,
    openDeals: 0,
    overdueTasks: 0,
  });
  assert.equal(result.data.dealListExact, true);

  const taskQueries = calls.filter((call) => call.table === "tasks");
  const dealQueries = calls.filter((call) => call.table === "opportunities");
  assert.ok(taskQueries.length >= 4, "each visible person gets open and overdue task counts");
  assert.ok(dealQueries.length >= 2, "each visible person gets an open deal count");
  for (const call of [...taskQueries, ...dealQueries]) {
    assert.equal(call.head, true, "counts come from the server, not fetched rows");
    assert.ok(
      call.filters.some(([kind, column, value]) => kind === "eq" && column === "tenant_id" && value === "tenant-1"),
      "every count is held to the signed-in business",
    );
  }
  assert.ok(
    taskQueries.some((call) =>
      call.filters.some(([kind, column, value]) => kind === "eq" && column === "owner" && value === "staff-1"),
    ),
    "task counts filter by the member owner",
  );
  assert.ok(
    dealQueries.some((call) =>
      call.filters.some(([kind, column, value]) => kind === "eq" && column === "action_owner" && value === "staff-1"),
    ),
    "deal counts filter by the deal owner",
  );
});

test("more than one live pipeline makes the open deal count plain text", async () => {
  const data = {
    pipelines: [
      { id: "pipe-1", tenant_id: "tenant-1", archived_at: null },
      { id: "pipe-2", tenant_id: "tenant-1", archived_at: null },
    ],
    pipeline_stages: [
      { id: "stage-1", pipeline_id: "pipe-1", is_won: false, is_lost: false },
      { id: "stage-2", pipeline_id: "pipe-2", is_won: false, is_lost: false },
    ],
    tasks: [],
    opportunities: [
      {
        tenant_id: "tenant-1",
        pipeline_id: "pipe-1",
        action_owner: "staff-1",
        closed_at: null,
        archived_at: null,
        deleted_at: null,
        stage_id: "stage-1",
        contact_lifecycle: "lead",
        contact_deleted_at: null,
      },
      {
        tenant_id: "tenant-1",
        pipeline_id: "pipe-2",
        action_owner: "staff-1",
        closed_at: null,
        archived_at: null,
        deleted_at: null,
        stage_id: "stage-2",
        contact_lifecycle: "lead",
        contact_deleted_at: null,
      },
    ],
  };
  const result = await readTeamWork(
    fakeSupabase(data),
    "tenant-1",
    "2026-12-20",
    [ANA],
  );
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok) return;
  assert.equal(result.data.work["staff-1"].openDeals, 2, "the count covers all live pipelines");
  assert.equal(result.data.dealListExact, false, "no one list shows deals across pipelines");
});

test("a member with nothing shows plain zeros, not a missing value", () => {
  assert.deepEqual(teamWorkFor({}, "missing"), {
    openTasks: 0,
    openDeals: 0,
    overdueTasks: 0,
  });
  assert.deepEqual(
    teamWorkFor({ "staff-1": { openTasks: 2, openDeals: 1, overdueTasks: 1 } }, "staff-1"),
    { openTasks: 2, openDeals: 1, overdueTasks: 1 },
  );
  assert.deepEqual(TEAM_WORK_LABELS, {
    openTasks: "Open tasks",
    openDeals: "Open deals",
    overdueTasks: "Overdue tasks",
  });
});

test("the busiest line names the person with the most open tasks and keeps a tie in row order", () => {
  const work = {
    "owner-1": { openTasks: 1, openDeals: 0, overdueTasks: 0 },
    "staff-1": { openTasks: 12, openDeals: 3, overdueTasks: 2 },
    "staff-2": { openTasks: 4, openDeals: 1, overdueTasks: 0 },
  };
  assert.equal(
    teamBusiestLine(PEOPLE, work, "client_admin", 3),
    "Most open tasks: Ana, 12",
  );
  assert.equal(
    teamBusiestLine(
      PEOPLE,
      {
        "owner-1": { openTasks: 4, openDeals: 0, overdueTasks: 0 },
        "staff-1": { openTasks: 4, openDeals: 0, overdueTasks: 0 },
        "staff-2": { openTasks: 0, openDeals: 0, overdueTasks: 0 },
      },
      "client_admin",
      3,
    ),
    "Most open tasks: Maria, 4",
  );
  assert.equal(
    teamBusiestLine(PEOPLE, {}, "client_admin", 3),
    "Most open tasks: Maria, 0",
  );
});

test("a one-member business reads the plain single-member line", () => {
  assert.equal(teamBusiestLine([OWNER], {}, "client_admin", 1), TEAM_SINGLE_MEMBER_LINE);
  assert.equal(TEAM_SINGLE_MEMBER_LINE, "Only you are on this team.");
});

test("a staff member sees only their own row, count and no busiest line", () => {
  const visible = visibleTeamPeople(PEOPLE, ANA.userId, "client_user");
  assert.deepEqual(visible.map((person) => person.userId), [ANA.userId]);
  assert.equal(visibleTeamPeople(PEOPLE, OWNER.userId, "client_admin").length, 3);
  assert.equal(
    teamBusiestLine(PEOPLE, { "staff-1": { openTasks: 2, openDeals: 1, overdueTasks: 0 } }, "client_user", 3),
    null,
    "a staff member never sees another member's count",
  );
  assert.equal(
    teamBusiestLine([ANA], { "staff-1": { openTasks: 2, openDeals: 1, overdueTasks: 0 } }, "client_user", 1),
    null,
  );
});

test("only open deals link, and only when the Pipeline owner filter lists the exact rows", () => {
  assert.deepEqual(teamWorkLinks("staff-1", { dealList: true }), {
    openTasks: null,
    openDeals: "/pipeline?owner=staff-1",
    overdueTasks: null,
  });
  assert.deepEqual(teamWorkLinks("staff-1", { dealList: false }), {
    openTasks: null,
    openDeals: null,
    overdueTasks: null,
  });
});

test("the team screen and its reads keep the new rules", () => {
  const page = readFileSync("app/(client)/settings/users/page.tsx", "utf8");
  const teamPeople = readFileSync("components/client/team/TeamPeople.tsx", "utf8");
  const teamWork = readFileSync("lib/db/team-work.ts", "utf8");
  const settings = readFileSync("app/(client)/settings/page.tsx", "utf8");
  const guides = readFileSync("lib/guides-content.ts", "utf8");

  assert.match(page, /if \(!isClientRole\(role\)\) notFound\(\)/);
  assert.match(page, /role: "client_user"/);
  assert.match(page, /A Staff member reads only their own membership, never the team list RPC/);
  assert.match(page, /readTeamWork\(supabase, tenant\.id, today, people\)/);
  assert.match(page, /teamBusiestLine\(/);
  assert.match(page, /work=\{workload\.data\.work\}/);
  assert.match(page, /dealList=\{dealList\}/);
  assert.doesNotMatch(page, /!can\(role, "settings\.write"\) \|\| role !== "client_admin"/);

  assert.match(teamPeople, /label="Workload"|>\s*Workload\s*</);
  assert.match(teamPeople, /TEAM_WORK_LABELS\.openTasks/);
  assert.match(teamPeople, /TEAM_WORK_LABELS\.openDeals/);
  assert.match(teamPeople, /TEAM_WORK_LABELS\.overdueTasks/);
  assert.match(teamPeople, /min-h-11/);
  assert.match(teamPeople, /canManage \? invites : \[\]/);
  assert.match(teamPeople, /if \(href && count > 0\)/);
  assert.match(teamPeople, /\{busiestLine \? <p className="text-xs text-muted">\{busiestLine\}<\/p> : null\}/);
  assert.doesNotMatch(teamPeople, /\/tasks\?owner/);

  assert.ok(
    (teamWork.match(/\.eq\("tenant_id", tenantId\)/g) ?? []).length >= 2,
    "both task and deal reads carry the tenant filter",
  );
  assert.match(teamWork, /\.eq\("owner", userId\)/);
  assert.match(teamWork, /\.eq\("action_owner", userId\)/);
  assert.match(teamWork, /\.eq\("status", "open"\)/);
  assert.match(teamWork, /\.lt\("due_date", today\)/);
  assert.match(teamWork, /\.is\("closed_at", null\)/);
  assert.match(teamWork, /\.eq\("contact\.lifecycle", "lead"\)/);
  assert.match(teamWork, /count: "exact",\s*head: true/);

  assert.match(settings, /role === "client_user" \?/);
  assert.match(settings, /Only the business owner can manage the team\./);

  const start = guides.indexOf('slug: "team"');
  const next = guides.indexOf("\n  {\n    topic:", start + 10);
  const article = guides.slice(start, next > start ? next : undefined);
  assert.match(article, /\*\*Workload\*\*/);
  assert.match(article, /\*\*Open tasks\*\*, \*\*Open deals\*\* and \*\*Overdue tasks\*\*/);
  assert.match(article, /\*\*Most open tasks: Ana, 12\*\*/);
  assert.match(article, /\*\*Only you are on this team\.\*\*/);
  assert.match(article, /\*\*Pipeline\*\*/);
  assert.match(article, /Only the business owner can manage the team\./);
  assert.doesNotMatch(article, /—/);
});
