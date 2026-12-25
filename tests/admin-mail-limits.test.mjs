import { beforeEach, mock, test } from "bun:test";
import assert from "node:assert/strict";

/**
 * The mail limits screen. One missing row reads `Not set`, a save writes the
 * value and one activity row, a refused save writes nothing, and only a
 * platform admin can save at all.
 */

let settings = new Map();
let profileRole = "praxis_admin";
let sessionError = null;
let audits = [];
let writes = [];

function settingsClient() {
  return {
    from(table) {
      if (table === "profiles") {
        return {
          select() {
            return {
              eq() {
                return {
                  maybeSingle: async () => ({ data: { role: profileRole }, error: null }),
                };
              },
            };
          },
        };
      }

      return {
        select() {
          return {
            in(column, keys) {
              return {
                returns: async () => ({
                  data: keys
                    .filter((key) => settings.has(key))
                    .map((key) => ({ key, value: settings.get(key) })),
                  error: null,
                }),
              };
            },
          };
        },
        upsert(patch) {
          writes.push({ kind: "upsert", patch });
          settings.set(patch.key, patch.value);
          return {
            select() {
              return {
                single: async () => ({ data: { ...patch }, error: null }),
              };
            },
          };
        },
        delete() {
          return {
            eq: async (column, key) => {
              writes.push({ kind: "delete", key });
              settings.delete(key);
              return { error: null };
            },
          };
        },
      };
    },
  };
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {} }));
mock.module("@/lib/supabase/admin", () => ({ getAdminSupabase: () => settingsClient() }));
mock.module("@/lib/auth/admin-context", () => ({
  requireAdminContext: async () => {
    if (sessionError) throw sessionError;
    return {
      session: { userId: "admin-1", profile: { role: "praxis_admin" } },
      supabase: settingsClient(),
    };
  },
}));

const auditModule = await import("@/lib/db/audit");
mock.module("@/lib/db/audit", () => ({
  ...auditModule,
  recordAuditOrThrow: async (input) => {
    audits.push(input);
  },
}));

const { AppError } = await import("@/lib/errors");
const { saveMailLimit } = await import("@/app/(admin)/admin/system/actions");
const { readMailLimitView } = await import("@/lib/mail/limit-view");
const { MAIL_LIMIT_ROWS, parseMailLimitValue } = await import("@/lib/mail/limit-rows");
const { clearSettingsCache } = await import("@/lib/cache/settings"); 

const STORED = {
  mail_plan_day_starter: "50",
  mail_plan_day_crm_system: "500",
  mail_plan_day_full_automate: "2000",
  mail_minute_limit: "10",
  mail_tenant_day_limit: "300",
  mail_global_day_limit: "2000",
  mail_cost_micros: "250",
  mail_warn_percent: "80",
};

beforeEach(() => {
  settings = new Map(Object.entries(STORED));
  profileRole = "praxis_admin";
  sessionError = null;
  audits = [];
  writes = [];
  clearSettingsCache();
});

test("every limit the gate reads has a row, with its stored value", async () => {
  const rows = await readMailLimitView();

  assert.deepEqual(
    rows.map((row) => row.key),
    [
      "mail_plan_day_starter",
      "mail_plan_day_crm_system",
      "mail_plan_day_full_automate",
      "mail_minute_limit",
      "mail_tenant_day_limit",
      "mail_global_day_limit",
      "mail_cost_micros",
      "mail_warn_percent",
    ],
  );
  assert.equal(rows.length, 8);
  assert.ok(rows.every((row) => typeof row.value === "number"));
  assert.ok(
    rows.every((row) => row.label.length > 0 && row.controls.endsWith(".")),
    "every row has a plain label and one sentence",
  );
});

test("a missing row reads Not set, never a zero or a blank", async () => {
  settings.delete("mail_warn_percent");
  settings.set("mail_cost_micros", "abc");

  const rows = await readMailLimitView();
  const warn = rows.find((row) => row.key === "mail_warn_percent");
  const cost = rows.find((row) => row.key === "mail_cost_micros");

  assert.equal(warn.value, null);
  assert.equal(cost.value, null, "a value the gate cannot read is missing too");
  assert.equal(rows.find((row) => row.key === "mail_minute_limit").value, 10);
});

test("a save writes the value and one activity row with the old and new value", async () => {
  const result = await saveMailLimit("mail_minute_limit", "20");

  assert.equal(result.error, null, String(result.error));
  assert.equal(result.value, 20);
  assert.equal(settings.get("mail_minute_limit"), "20");

  assert.equal(writes.length, 1);
  assert.equal(writes[0].patch.key, "mail_minute_limit");
  assert.equal(writes[0].patch.value, "20");
  assert.equal(writes[0].patch.updated_by, "admin-1");

  assert.equal(audits.length, 1);
  assert.equal(audits[0].action, "mail_limit_changed");
  assert.equal(audits[0].actorId, "admin-1");
  assert.equal(audits[0].actorRole, "praxis_admin");
  assert.equal(audits[0].detail.key, "mail_minute_limit");
  assert.equal(audits[0].detail.from, "10");
  assert.equal(audits[0].detail.to, "20");
  assert.equal(audits[0].detail.label, "Business minute limit");
});

test("a non-admin is refused before any lookup, write or activity row", async () => {
  sessionError = new AppError("CRM_UNAUTHORIZED", { detail: { reason: "Role cannot read admin" } });

  const result = await saveMailLimit("mail_minute_limit", "20");

  assert.ok(result.error, "a refusal answers with a line");
  assert.match(result.error, /CRM_UNAUTHORIZED/);
  assert.equal(writes.length, 0);
  assert.equal(audits.length, 0);
  assert.equal(settings.get("mail_minute_limit"), "10");
});

test("a session whose stored role is not platform admin still cannot write", async () => {
  profileRole = "client_admin";

  const result = await saveMailLimit("mail_minute_limit", "20");

  assert.ok(result.error, "the store refuses the role on its own");
  assert.equal(writes.length, 0);
  assert.equal(settings.get("mail_minute_limit"), "10");
});

test("a value that is not a plain number is refused and stores nothing", async () => {
  for (const input of ["", " ", "abc", "-1", "1.5", "1 0", "10x", "+4"]) {
    writes = [];
    audits = [];
    const result = await saveMailLimit("mail_minute_limit", input);
    assert.ok(result.error, JSON.stringify(input));
    assert.equal(writes.length, 0, JSON.stringify(input));
    assert.equal(audits.length, 0, JSON.stringify(input));
    assert.equal(settings.get("mail_minute_limit"), "10");
  }
});

test("each row refuses a value outside its own range", async () => {
  for (const [key, input] of [
    ["mail_plan_day_starter", "0"],
    ["mail_plan_day_starter", "100001"],
    ["mail_minute_limit", "0"],
    ["mail_minute_limit", "1001"],
    ["mail_global_day_limit", "1000001"],
    ["mail_warn_percent", "0"],
    ["mail_warn_percent", "101"],
    ["mail_cost_micros", "1000001"],
  ]) {
    writes = [];
    audits = [];
    const result = await saveMailLimit(key, input);
    assert.ok(result.error, `${key} must refuse ${input}`);
    assert.equal(writes.length, 0, `${key} ${input}`);
    assert.equal(settings.get(key), STORED[key], `${key} ${input}`);
  }

  assert.equal((await saveMailLimit("mail_cost_micros", "0")).error, null, "zero cost is allowed");
  assert.equal((await saveMailLimit("mail_warn_percent", "100")).error, null);
});

test("a key the gate does not read is refused", async () => {
  for (const key of ["mail_unknown_limit", "mail_global_paused", ""]) {
    const result = await saveMailLimit(key, "5");
    assert.ok(result.error, key);
    assert.equal(writes.length, 0, key);
    assert.equal(audits.length, 0, key);
  }
});

test("the parse rule itself names the range and the digit rule", () => {
  const minute = MAIL_LIMIT_ROWS.find((row) => row.key === "mail_minute_limit");
  assert.equal(parseMailLimitValue(minute, "abc").ok, false);
  assert.match(parseMailLimitValue(minute, "1001").error, /from 1 to 1000/);
  assert.deepEqual(parseMailLimitValue(minute, " 12 "), { ok: true, value: 12 });
  assert.equal(parseMailLimitValue(minute, "").error, "Enter a number. An empty value stops all sending.");
});
