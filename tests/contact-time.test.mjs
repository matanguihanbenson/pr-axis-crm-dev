import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ContactTimeCard } from "@/components/client/contacts/ContactTimeCard";
import {
  CONTACT_TIME_COPY,
  CONTACT_TIME_MAX_PAGE,
  CONTACT_TIME_PAGE_SIZE,
  contactTimeHref,
  contactTimeLimit,
  contactTimePage,
  mapContactTime,
} from "@/lib/contact-time";
import { formatDuration, formatHours } from "@/lib/time-entries";

function entry(index, overrides = {}) {
  return {
    id: `entry-${index}`,
    minutes: 60,
    spent_on: "2026-12-22",
    project_id: `project-${index}`,
    project_name: `Project ${index}`,
    task_id: null,
    task_title: null,
    creator_label: "Mia Person",
    ...overrides,
  };
}

test("contact time drops running timers and keeps one-decimal totals from the range", () => {
  const data = mapContactTime(
    {
      total_minutes: 150,
      week_minutes: 90,
      has_more: false,
      entries: [
        entry(1, { minutes: 90, task_id: "task-1", task_title: "Install door" }),
        entry(2, { minutes: null, project_name: "Running timer" }),
        entry(3, { minutes: 0 }),
      ],
    },
    1,
  );

  assert.equal(data.totalMinutes, 150);
  assert.equal(data.weekMinutes, 90);
  assert.equal(data.entries.length, 1);
  assert.equal(data.entries[0].minutes, 90);
  assert.equal(formatDuration(data.entries[0].minutes), "1h 30m");
  assert.equal(data.entries[0].projectHref, "/projects/project-1");
  assert.equal(data.entries[0].taskTitle, "Install door");
  assert.equal(formatHours(data.totalMinutes), "2.5 h");
  assert.equal(formatHours(data.weekMinutes), "1.5 h");

  const all = readFileSync("supabase/migrations/20261223130000_time_week_fixes.sql", "utf8");
  const start = all.indexOf("function public.time_entries_contact_page");
  assert.ok(start >= 0);
  const sql = all.slice(start);
  assert.match(sql, /e\.minutes is not null/);
  assert.match(sql, /p\.contact_id = p_contact/);
  assert.match(sql, /p\.company_id = v_company/);
  assert.match(sql, /order by m\.spent_on desc, m\.created_at desc, m\.id desc/);
  assert.match(sql, /m\.spent_on >= v_week_start/);
  assert.match(sql, /m\.spent_on <= least\(v_today, v_week_start \+ 6\)/);
  assert.equal(sql.includes("v_week_start + 7"), false);
});

test("contact time shows the empty state with no rows and no Show more", () => {
  const data = mapContactTime(
    { total_minutes: 0, week_minutes: 0, has_more: false, entries: [] },
    1,
  );
  assert.equal(data.totalMinutes, 0);
  assert.deepEqual(data.entries, []);
  assert.equal(CONTACT_TIME_COPY.empty, "No time on this account yet.");

  const html = renderToStaticMarkup(
    createElement(ContactTimeCard, { data, contactId: "contact-1" }),
  );
  assert.ok(html.includes("No time on this account yet."));
  assert.equal(html.includes("Show more"), false);
  assert.equal(html.includes("Total logged"), false);
  assert.equal(/href="\/projects\//.test(html), false);
});

test("contact time shows twenty rows then Show more by server page", () => {
  const rows = Array.from({ length: CONTACT_TIME_PAGE_SIZE }, (_, index) =>
    entry(index + 1),
  );
  const data = mapContactTime(
    { total_minutes: 1200, week_minutes: 600, has_more: true, entries: rows },
    1,
  );

  assert.equal(data.entries.length, CONTACT_TIME_PAGE_SIZE);
  assert.equal(data.hasMore, true);
  assert.equal(contactTimePage("1"), 1);
  assert.equal(contactTimePage("2"), 2);
  assert.equal(contactTimePage(undefined), 1);
  assert.equal(contactTimePage("999"), CONTACT_TIME_MAX_PAGE);
  assert.equal(contactTimeLimit(1), 20);
  assert.equal(contactTimeLimit(2), 40);
  assert.equal(contactTimeHref("contact-1", 2), "/contacts/contact-1?timePage=2#contact-time");

  const html = renderToStaticMarkup(
    createElement(ContactTimeCard, { data, contactId: "contact-1" }),
  );
  assert.equal((html.match(/href="\/projects\/project-/g) ?? []).length, 20);
  assert.ok(html.includes("Show more"));
  assert.ok(html.includes("/contacts/contact-1?timePage=2#contact-time"));
  assert.ok(html.includes("20.0 h"));
  assert.ok(html.includes("10.0 h"));
  assert.ok(html.includes("1h"));

  const second = mapContactTime(
    {
      total_minutes: 1200,
      week_minutes: 600,
      has_more: false,
      entries: [...rows, entry(21), entry(22)],
    },
    2,
  );
  const secondHtml = renderToStaticMarkup(
    createElement(ContactTimeCard, { data: second, contactId: "contact-1" }),
  );
  assert.equal(second.hasMore, false);
  assert.equal(secondHtml.includes("Show more"), false);
});

test("contact time row facts and one-decimal hours render at every width", () => {
  const data = mapContactTime(
    {
      total_minutes: 90,
      week_minutes: 90,
      has_more: false,
      entries: [
        entry(1, {
          minutes: 90,
          spent_on: "2026-12-22",
          project_name: "Website build",
          task_id: "task-1",
          task_title: "Install door",
          creator_label: "Mia Person",
        }),
      ],
    },
    1,
  );
  const html = renderToStaticMarkup(
    createElement(ContactTimeCard, { data, contactId: "contact-1" }),
  );
  assert.ok(html.includes("Time"));
  assert.ok(html.includes("Total logged"));
  assert.ok(html.includes("This week"));
  assert.ok(html.includes("1.5 h"));
  assert.ok(html.includes("Dec 22, 2026"));
  assert.ok(html.includes("Website build"));
  assert.ok(html.includes('href="/projects/project-1"'));
  assert.ok(html.includes("Install door"));
  assert.ok(html.includes("Mia Person"));
  assert.ok(html.includes("1h 30m"));
  assert.ok(html.includes("min-h-11"));
  assert.equal(html.includes("shadow-"), false);
});

test("contact time is gated on Projects, uses one session-scoped read, and stays tenant scoped", () => {
  const page = readFileSync("app/(client)/contacts/[id]/page.tsx", "utf8");
  const reader = readFileSync("lib/db/contact-time.ts", "utf8");
  const component = readFileSync("components/client/contacts/ContactTimeCard.tsx", "utf8");
  const allSql = readFileSync("supabase/migrations/20261223130000_time_week_fixes.sql", "utf8");
  const sql = allSql.slice(allSql.indexOf("function public.time_entries_contact_page"));

  assert.match(page, /hasProjects/);
  assert.match(page, /page && hasProjects\s*\n\s*\? getContactTimePage\(supabase/);
  assert.match(page, /page\?\.data && hasProjects && contactTime\?\.ok/);
  assert.match(page, /<ContactTimeCard data=\{contactTime\.data\} contactId=\{record\.id\} \/>/);
  assert.ok(page.indexOf("</ContactPageBlocks>") < page.indexOf("<ContactTimeCard"));
  assert.equal((reader.match(/\.rpc\("time_entries_contact_page"/g) ?? []).length, 1);
  assert.equal(reader.includes("tenantId"), false);
  assert.equal(reader.includes("p_tenant"), false);
  assert.match(sql, /v_tenant uuid := public\.app_current_tenant_id\(\)/);
  assert.match(sql, /c\.tenant_id = v_tenant/);
  assert.match(sql, /e\.tenant_id = v_tenant/);
  assert.match(sql, /p\.tenant_id = v_tenant/);
  assert.equal(sql.includes("p_tenant"), false);
  assert.match(component, /formatHours\(/);
  assert.match(component, /formatDuration\(/);
  assert.match(component, /min-h-11/);
  assert.doesNotMatch(component, /shadow-/);
});
