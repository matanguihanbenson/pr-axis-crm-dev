import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Business-wide Activity page: plain copy, type and person filters, record
 * links with an empty link for rows that have no target_id, tenant scope,
 * empty state, the 44 px row contract and the pager.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

const pageSource = readFileSync("app/(client)/activity/page.tsx", "utf8");
const filtersSource = readFileSync("components/client/activity/ActivityFilters.tsx", "utf8");
const modulesSource = readFileSync("lib/modules.ts", "utf8");
const shellSource = readFileSync("components/client/AppShell.tsx", "utf8");
const settingsSource = readFileSync("app/(client)/settings/page.tsx", "utf8");
const companySource = readFileSync("components/client/company/CompanyOverviewCards.tsx", "utf8");
const guidesSource = readFileSync("lib/guides-content.ts", "utf8");

mock.module("server-only", () => ({}));
const {
  ACTIVITY_COPY,
  ACTIVITY_PAGE_SIZE,
  ACTIVITY_TYPE_FILTERS,
  activityHref,
  activityListHref,
  activitySummaryLine,
  activityTypeTargetTypes,
  activityWindows,
  parseActivityPerson,
  parseActivityType,
} = await import("@/lib/activity-list");
const { activitySentence } = await import("@/lib/activity");
const { getActivityPage } = await import("@/lib/db/activity");

const now = new Date("2026-12-23T12:00:00.000Z");
const day = (value) => `2026-12-23T${value}:00.000Z`;

test("the Activity page copy, filters and row links hold the rules", () => {
  assert.equal(ACTIVITY_COPY.emptyTitle, "No activity yet.");
  assert.equal(ACTIVITY_COPY.emptyDescription, "It shows up here as you and your team work.");
  assert.equal(ACTIVITY_COPY.typeLabel, "Activity type");
  assert.equal(ACTIVITY_COPY.recordsToday, "Records today");
  assert.equal(ACTIVITY_COPY.recordsThisWeek, "Records this week");
  assert.equal(ACTIVITY_COPY.lastThing, "Last thing that happened");
  assert.deepEqual(
    ACTIVITY_TYPE_FILTERS.map((entry) => entry.label),
    ["All", "Money", "Contacts", "Projects", "Team"],
  );
  assert.equal(parseActivityType("money"), "money");
  assert.equal(parseActivityType("bogus"), "all");
  assert.equal(parseActivityType(["team"]), "all");
  assert.deepEqual(activityTypeTargetTypes("money"), ["quote", "invoice", "expense"]);
  assert.equal(activityTypeTargetTypes("all"), null);
  assert.equal(parseActivityPerson("  Ana Cruz  "), "Ana Cruz");
  assert.equal(parseActivityPerson("x".repeat(300)).length, 200);

  assert.equal(activityListHref({ type: "money", person: "Ana Cruz", page: 1 }), "/activity?type=money&person=Ana+Cruz");
  assert.equal(activityListHref({ type: "all", person: "", page: 3 }), "/activity?page=3");
  assert.equal(activityListHref({}), "/activity");

  const contactId = "11111111-1111-4111-8111-111111111111";
  const invoiceId = "22222222-2222-4222-8222-222222222222";
  assert.equal(activityHref({ target_type: "contact", target_id: contactId }), `/contacts/${contactId}`);
  assert.equal(activityHref({ target_type: "invoice", target_id: invoiceId }), `/invoices/${invoiceId}`);
  assert.equal(activityHref({ target_type: "plan", target_id: null }), null);
  assert.equal(activityHref({ target_type: "module", target_id: "33333333-3333-4333-8333-333333333333" }), null);
  assert.equal(activityHref({ target_type: "team", target_id: null }), null);
  assert.equal(activityHref({ target_type: "expense", target_id: "44444444-4444-4444-8444-444444444444" }), null);
  assert.equal(activitySummaryLine("  Ana   sent an invoice.  "), "Ana sent an invoice.");
  assert.ok(activitySummaryLine("x".repeat(140)).length <= 120);
});

test("the Activity page uses the shared strip, filters, pager and 44 px link rows", () => {
  assert.match(pageSource, /<ListSummaryStrip tiles=\{tiles\}/);
  assert.match(pageSource, /from "@\/components\/shared\/ListSummaryStrip"/);
  assert.match(pageSource, /<EmptyState/);
  assert.match(pageSource, /ACTIVITY_COPY\.emptyTitle/);
  assert.match(pageSource, /ACTIVITY_COPY\.emptyDescription/);
  assert.match(pageSource, /<Pagination page=\{page\} pages=\{pages\} href=\{hrefFor\} label="Activity pages"/);
  assert.match(pageSource, /role !== "client_admin"\) notFound\(\)/);
  assert.match(pageSource, /getActivityPage\(supabase, tenant\.id/);
  assert.match(pageSource, /min-h-11/);
  assert.match(pageSource, /py-1\.5/);
  assert.match(pageSource, /leading-4/);
  assert.match(pageSource, /line-clamp-2/);
  assert.match(pageSource, /activityHref\(row\)/);
  assert.match(pageSource, /\{href \? \([\s\S]*?<Link href=\{href\}/);
  assert.match(pageSource, /<div className=\{ROW_CLASS\}>\{body\}<\/div>/);
  assert.match(pageSource, /data-activity-id=\{row\.id\}/);

  assert.match(filtersSource, /ViewSwitcher/);
  assert.match(filtersSource, /useFilterUrl/);
  assert.match(filtersSource, /resetPage: true/);
  assert.match(filtersSource, /ACTIVITY_COPY\.typeLabel/);
  assert.match(filtersSource, /ACTIVITY_COPY\.personLabel/);
  assert.match(filtersSource, /ACTIVITY_COPY\.anyPerson/);
  assert.match(pageSource, /Newest first/);

  assert.match(modulesSource, /\{ href: "\/activity", label: "Activity", icon: "activity", ownerOnly: true \}/);
  assert.match(modulesSource, /"dashboard",\s*"activity",\s*"reports"/);
  assert.match(shellSource, /activity: History/);
  assert.match(settingsSource, /href="\/activity"/);
  assert.match(companySource, /href="\/activity"/);
  assert.equal(existsSync("app/(client)/settings/activity/page.tsx"), false);
  assert.equal(guidesSource.includes("/settings/activity"), false);

  const articleStart = guidesSource.indexOf('slug: "activity-log"');
  assert.ok(articleStart > 0);
  const article = guidesSource.slice(articleStart, guidesSource.indexOf('slug: "email-templates"', articleStart));
  assert.match(article, /slug: "activity-log"[\s\S]*?steps: \[/);
  assert.match(article, /A row an automation wrote ends with the name of the rule that did it\./);
  assert.match(article, /Rows for a plan change, a bought module, or a team member joining have no link on purpose/);
  assert.match(article, /routes: \[\s*"\/activity"/);
  assert.match(article, /"Previous"/);
  assert.match(article, /"Next"/);
  assert.ok(readFileSync("features/help/components/HelpArticleNav.tsx", "utf8").includes("Previous: {previous.title}"));
});

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  test.skip("Activity page database checks need the Supabase environment", () => {});
} else {
  const db = connectDatabase(databaseUrl);
  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const stamp = Date.now();
  const password = `ActivityPage-${stamp}`;
  const tenants = [];
  const users = [];
  let tenantA;
  let tenantB;
  let tenantC;
  let tenantD;
  let ownerA;
  let ownerB;
  let staffA;

  async function createTenant(label) {
    const digit = label.charCodeAt(0) % 10;
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Activity Page QA ${label}`,
        slug: `activity-page-qa-${stamp}-${label}`,
        status: "active",
        plan: "starter",
        provider: "plivo",
        phone_number: `+1555${String(stamp).slice(-6)}${digit}`,
        a2p_status: "not_required",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function createPerson(tenantId, label, role, fullName) {
    const email = `activity-page-${stamp}-${label}@example.com`;
    const created = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    assert.equal(created.error, null, String(created.error));
    const userId = created.data.user.id;
    users.push(userId);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: userId, role });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({ tenant_id: tenantId, active_tenant_id: tenantId, role, full_name: fullName })
      .eq("id", userId);
    assert.equal(profile.error, null, String(profile.error));
    return { email, userId };
  }

  async function signedIn(person) {
    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signed = await client.auth.signInWithPassword({ email: person.email, password });
    assert.equal(signed.error, null, String(signed.error));
    return client;
  }

  beforeAll(async () => {
    const base = readFileSync("supabase/migrations/20261218080000_activity_log.sql", "utf8");
    await db.unsafe(base);
    await db.unsafe(base);
    await db.unsafe(readFileSync("supabase/migrations/20261223150000_activity_record_ids.sql", "utf8"));
    const migration = readFileSync("supabase/migrations/20261225180000_activity_page.sql", "utf8");
    await db.unsafe(migration);
    await db.unsafe(migration);
    await db.unsafe("notify pgrst, 'reload schema'");
    await new Promise((resolve) => setTimeout(resolve, 1200));

    tenantA = await createTenant("a");
    tenantB = await createTenant("b");
    tenantC = await createTenant("c");
    tenantD = await createTenant("d");
    ownerA = await createPerson(tenantA, "owner-a", "client_admin", "Ana Cruz");
    ownerB = await createPerson(tenantB, "owner-b", "client_admin", "Ben Santos");
    staffA = await createPerson(tenantA, "staff-a", "client_user", "Cara Lim");

    const target = () => crypto.randomUUID();
    const rows = [
      {
        tenant_id: tenantA,
        actor_user_id: ownerA.userId,
        actor_name: "Ana Cruz",
        action: "contact.created",
        target_type: "contact",
        target_label: "Kai",
        target_id: target(),
        created_at: day("11:30"),
      },
      {
        tenant_id: tenantA,
        actor_user_id: ownerA.userId,
        actor_name: "Ana Cruz",
        action: "invoice.paid",
        target_type: "invoice",
        target_label: "INV-0012",
        target_id: target(),
        created_at: day("10:00"),
      },
      {
        tenant_id: tenantA,
        actor_user_id: null,
        actor_name: "Rina",
        action: "quote.sent",
        target_type: "quote",
        target_label: "Q-0007",
        target_id: target(),
        created_at: "2026-12-22T15:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        actor_user_id: ownerA.userId,
        actor_name: "Ana Cruz",
        action: "deal.created",
        target_type: "deal",
        target_label: "Roof repair",
        target_id: target(),
        created_at: "2026-12-21T09:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        actor_user_id: ownerA.userId,
        actor_name: "Ana Cruz",
        action: "expense.added",
        target_type: "expense",
        target_label: "Supplier",
        target_id: null,
        created_at: day("08:00"),
      },
      {
        tenant_id: tenantA,
        actor_user_id: null,
        actor_name: "Rina",
        action: "team.joined",
        target_type: "team",
        target_label: "Cara Lim",
        target_id: null,
        created_at: "2026-12-18T12:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        actor_user_id: null,
        actor_name: "Automatic",
        action: "plan.changed",
        target_type: "plan",
        target_label: "Starter",
        target_id: null,
        created_at: "2026-12-10T12:00:00.000Z",
      },
      {
        tenant_id: tenantA,
        actor_user_id: ownerA.userId,
        actor_name: "Ana Cruz",
        action: "task.completed",
        target_type: "task",
        target_label: "Send quote",
        target_id: target(),
        created_at: day("09:00"),
      },
      {
        tenant_id: tenantB,
        actor_user_id: ownerB.userId,
        actor_name: "Ben Santos",
        action: "contact.created",
        target_type: "contact",
        target_label: "Other business",
        target_id: target(),
        created_at: day("11:45"),
      },
    ];
    const inserted = await service.from("activity_log").insert(rows);
    assert.equal(inserted.error, null, String(inserted.error));

    const pagerRows = Array.from({ length: 51 }, (_, index) => ({
      tenant_id: tenantC,
      actor_name: "Pager",
      action: "contact.updated",
      target_type: "contact",
      target_label: `Row ${String(index).padStart(2, "0")}`,
      target_id: target(),
      created_at: new Date(Date.UTC(2026, 11, 23, 0, index)).toISOString(),
    }));
    const pager = await service.from("activity_log").insert(pagerRows);
    assert.equal(pager.error, null, String(pager.error));
  });

  afterAll(async () => {
    for (const tenantId of tenants) {
      await service.from("activity_log").delete().eq("tenant_id", tenantId);
      await service.from("tenant_members").delete().eq("tenant_id", tenantId);
      await service.from("tenants").delete().eq("id", tenantId);
    }
    for (const userId of users) await service.auth.admin.deleteUser(userId);
    await db.close();
  });

  test("tenant scope: a second business never shows its rows", async () => {
    const a = await getActivityPage(service, tenantA, { page: 1, timeZone: "UTC", now });
    assert.equal(a.ok, true, JSON.stringify(a));
    assert.equal(a.data.total, 8);
    assert.ok(a.data.rows.every((row) => row.tenant_id === tenantA));
    assert.ok(!a.data.rows.some((row) => row.target_label === "Other business"));

    const b = await getActivityPage(service, tenantB, { page: 1, timeZone: "UTC", now });
    assert.equal(b.ok, true, JSON.stringify(b));
    assert.equal(b.data.total, 1);
    assert.equal(b.data.rows[0].target_label, "Other business");

    const clientA = await signedIn(ownerA);
    const signedInPage = await getActivityPage(clientA, tenantA, { page: 1, timeZone: "UTC", now });
    assert.equal(signedInPage.ok, true, JSON.stringify(signedInPage));
    assert.equal(signedInPage.data.total, 8);
    assert.ok(signedInPage.data.rows.every((row) => row.tenant_id === tenantA));
    await clientA.auth.signOut();

    const staffClient = await signedIn(staffA);
    const staffPage = await getActivityPage(staffClient, tenantA, { page: 1, timeZone: "UTC", now });
    assert.equal(staffPage.ok, true, JSON.stringify(staffPage));
    assert.equal(staffPage.data.total, 0, "staff cannot read the owner-only activity log");
    await staffClient.auth.signOut();
  });

  test("type and person filters run in the database and keep the summary overall", async () => {
    const expected = {
      money: 3,
      contacts: 1,
      projects: 2,
      team: 2,
      all: 8,
    };
    for (const [type, total] of Object.entries(expected)) {
      const result = await getActivityPage(service, tenantA, {
        type,
        page: 1,
        timeZone: "UTC",
        now,
      });
      assert.equal(result.ok, true, JSON.stringify(result));
      assert.equal(result.data.total, total, `${type} count`);
      assert.equal(result.data.today, 4, `${type} keeps the overall today count`);
      assert.equal(result.data.week, 6, `${type} keeps the overall week count`);
      assert.equal(result.data.last?.target_label, "Kai", `${type} keeps the overall latest row`);
    }

    const byPerson = await getActivityPage(service, tenantA, {
      person: "Ana Cruz",
      page: 1,
      timeZone: "UTC",
      now,
    });
    assert.equal(byPerson.ok, true, JSON.stringify(byPerson));
    assert.equal(byPerson.data.total, 5);
    assert.ok(byPerson.data.rows.every((row) => row.actor_name === "Ana Cruz"));
    assert.deepEqual([...byPerson.data.people].sort(), ["Ana Cruz", "Automatic", "Rina"]);

    const combined = await getActivityPage(service, tenantA, {
      type: "money",
      person: "Ana Cruz",
      page: 1,
      timeZone: "UTC",
      now,
    });
    assert.equal(combined.ok, true, JSON.stringify(combined));
    assert.equal(combined.data.total, 2);
    assert.deepEqual(
      combined.data.rows.map((row) => row.action),
      ["invoice.paid", "expense.added"],
    );

    const missing = await getActivityPage(service, tenantA, {
      person: "Nobody",
      page: 1,
      timeZone: "UTC",
      now,
    });
    assert.equal(missing.ok, true, JSON.stringify(missing));
    assert.equal(missing.data.total, 0);
    assert.equal(missing.data.rows.length, 0);
    assert.equal(missing.data.people.length, 3);

    const rowsInOrder = await getActivityPage(service, tenantA, {
      page: 1,
      timeZone: "UTC",
      now,
    });
    assert.equal(rowsInOrder.ok, true);
    assert.equal(rowsInOrder.data.rows[0].target_label, "Kai");
    assert.equal(rowsInOrder.data.rows.at(-1).target_label, "Starter");
    assert.equal(
      activitySentence({
        action: rowsInOrder.data.rows[0].action,
        actor: rowsInOrder.data.rows[0].actor_name,
        targetType: rowsInOrder.data.rows[0].target_type,
        targetLabel: rowsInOrder.data.rows[0].target_label,
      }),
      "Ana Cruz created contact Kai.",
    );
  });

  test("the pager returns 50 rows and then the last row", async () => {
    const first = await getActivityPage(service, tenantC, { page: 1, timeZone: "UTC", now });
    assert.equal(first.ok, true, JSON.stringify(first));
    assert.equal(first.data.total, 51);
    assert.equal(first.data.rows.length, ACTIVITY_PAGE_SIZE);
    assert.equal(first.data.rows[0].target_label, "Row 50");
    assert.equal(first.data.rows.at(-1).target_label, "Row 01");

    const second = await getActivityPage(service, tenantC, { page: 2, timeZone: "UTC", now });
    assert.equal(second.ok, true, JSON.stringify(second));
    assert.equal(second.data.page, 2);
    assert.equal(second.data.rows.length, 1);
    assert.equal(second.data.rows[0].target_label, "Row 00");
  });

  test("an empty business gives the empty state shape and the window boundaries hold", async () => {
    const empty = await getActivityPage(service, tenantD, { page: 1, timeZone: "UTC", now });
    assert.equal(empty.ok, true, JSON.stringify(empty));
    assert.deepEqual(
      {
        rows: empty.data.rows,
        total: empty.data.total,
        today: empty.data.today,
        week: empty.data.week,
        last: empty.data.last,
        people: empty.data.people,
      },
      { rows: [], total: 0, today: 0, week: 0, last: null, people: [] },
    );
    assert.equal(`${ACTIVITY_COPY.emptyTitle} ${ACTIVITY_COPY.emptyDescription}`, "No activity yet. It shows up here as you and your team work.");

    const windows = activityWindows(now, "UTC");
    assert.equal(windows.todayFrom, "2026-12-23T00:00:00.000Z");
    assert.equal(windows.todayTo, "2026-12-24T00:00:00.000Z");
    assert.equal(windows.weekFrom, "2026-12-21T00:00:00.000Z");
  });
}
