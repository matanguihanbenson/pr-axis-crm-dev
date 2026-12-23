import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

mock.module("server-only", () => ({}));

const {
  PROJECT_TEMPLATES,
  PROJECT_TEMPLATE_COPY,
  PROJECT_TEMPLATE_OPTIONS,
  PROJECT_TEMPLATE_IDS,
  buildProjectTemplateTasks,
  getProjectTemplate,
} = await import("@/lib/project-templates");
const { createProjectWithTemplate } = await import("@/lib/db/project-templates");

const project = {
  name: "Template project",
  companyId: null,
  contactId: null,
  valueCents: null,
  startDate: "2026-12-23",
  dueDate: null,
  stage: "plan",
  notes: null,
};

function fakeAdmin({ taskError = null } = {}) {
  const calls = { projects: [], tasks: [] };
  return {
    calls,
    from(table) {
      return {
        insert(rows) {
          calls[table].push(rows);
          if (table === "projects") {
            return {
              select() {
                return {
                  single: async () => ({ data: { id: "project-1" }, error: null }),
                };
              },
            };
          }
          if (table === "tasks") {
            return {
              select: async () =>
                taskError
                  ? { data: null, error: taskError }
                  : {
                      data: rows.map((row, index) => ({ id: `task-${index}`, ...row })),
                      error: null,
                    },
            };
          }
          throw new Error(`unexpected table ${table}`);
        },
      };
    },
  };
}

test("the three ready templates have the requested plain steps in due order", () => {
  assert.deepEqual(
    PROJECT_TEMPLATES.map((template) => template.name),
    ["Website project", "Social media month", "Maintenance retainer"],
  );
  assert.deepEqual(
    PROJECT_TEMPLATES.map((template) => template.steps.map((step) => step.title)),
    [
      ["Brief", "Deposit invoice", "Design", "Build", "Content", "Review", "Launch", "Handover"],
      ["Content plan", "Shoot or assets", "Schedule", "Publish", "Report"],
      ["Monthly check", "Updates", "Backup", "Report"],
    ],
  );
  assert.deepEqual(PROJECT_TEMPLATE_IDS, ["none", "website", "social_media", "maintenance"]);
  assert.deepEqual(PROJECT_TEMPLATE_OPTIONS[0], {
    value: "none",
    label: PROJECT_TEMPLATE_COPY.noTemplate,
  });
  assert.equal(PROJECT_TEMPLATE_COPY.noTemplate, "No template");
  assert.equal(getProjectTemplate("none"), null);
  assert.equal(getProjectTemplate("website")?.name, "Website project");
});

test("each template builds its tasks with each due day after the one before", () => {
  for (const template of PROJECT_TEMPLATES) {
    const tasks = buildProjectTemplateTasks(template.id, "2027-01-04");
    assert.deepEqual(
      tasks.map((task) => task.title),
      template.steps.map((step) => step.title),
    );
    for (let index = 1; index < tasks.length; index += 1) {
      assert.ok(
        tasks[index].dueDate > tasks[index - 1].dueDate,
        `${template.name}: ${tasks[index].title} is due after the one before`,
      );
    }
  }
  assert.deepEqual(buildProjectTemplateTasks("none", "2027-01-04"), []);
  assert.deepEqual(buildProjectTemplateTasks("unknown", "2027-01-04"), []);
});

test("No template creates no tasks and a chosen template creates all tasks in one batch", async () => {
  const none = fakeAdmin();
  const noneResult = await createProjectWithTemplate(
    none,
    "tenant-1",
    project,
    "none",
    "2026-12-23",
  );
  assert.equal(noneResult.ok, true);
  assert.equal(noneResult.data.tasksAdded, 0);
  assert.equal(noneResult.data.tasksError, null);
  assert.equal(none.calls.tasks.length, 0, "No template inserts no task");

  const website = fakeAdmin();
  const websiteResult = await createProjectWithTemplate(
    website,
    "tenant-1",
    project,
    "website",
    "2026-12-23",
  );
  assert.equal(websiteResult.ok, true);
  assert.equal(websiteResult.data.tasksAdded, 8);
  assert.equal(websiteResult.data.tasksError, null);
  assert.equal(website.calls.tasks.length, 1, "all template tasks use one insert");
  assert.equal(website.calls.tasks[0].length, 8);
  assert.equal(website.calls.tasks[0].every((row) => row.project_id === "project-1"), true);
  assert.deepEqual(
    website.calls.tasks[0].map((row) => row.title),
    ["Brief", "Deposit invoice", "Design", "Build", "Content", "Review", "Launch", "Handover"],
  );
  const dates = website.calls.tasks[0].map((row) => row.due_date);
  assert.equal(dates.every((date, index) => index === 0 || date > dates[index - 1]), true);
});

test("a task failure after the project lands reports the project without its steps", async () => {
  const admin = fakeAdmin({ taskError: { message: "tasks insert refused" } });
  const result = await createProjectWithTemplate(
    admin,
    "tenant-1",
    project,
    "website",
    "2026-12-23",
  );
  assert.equal(result.ok, true, "the project itself is kept and visible");
  assert.equal(result.data.id, "project-1");
  assert.equal(result.data.tasksAdded, 0);
  assert.ok(result.data.tasksError, "the failed task insert is returned for logging");
  assert.equal(result.data.tasksError.detail.thrown, "tasks insert refused");
  assert.equal(admin.calls.projects.length, 1, "the project insert happened once");

  const dialog = readFileSync("components/client/projects/ProjectDialog.tsx", "utf8");
  assert.match(dialog, /result\.tasksFailed/);
  assert.match(dialog, /PROJECT_TEMPLATE_COPY\.partial/);
  assert.match(dialog, /PROJECT_TEMPLATE_COPY\.retry/);
  assert.match(dialog, /applyProjectTemplateAction/);

  const fill = readFileSync("components/client/projects/ProjectTemplateActions.tsx", "utf8");
  assert.match(fill, /ConfirmDialog/);
  assert.match(fill, /destructive=\{false\}/);
  assert.match(fill, /PROJECT_TEMPLATES\.map/);
  assert.match(fill, /PROJECT_TEMPLATE_COPY\.confirmLabel/);
  assert.equal(PROJECT_TEMPLATE_COPY.partial, "The project was made without its steps.");
  assert.equal(PROJECT_TEMPLATE_COPY.retry, "Add the steps again");
});
