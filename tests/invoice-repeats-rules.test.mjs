import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  repeatNextDate,
  repeatSummaryWords,
  repeatRuleWords,
  INVOICE_REPEAT,
} from "../lib/invoice-repeats.ts";

const rules = readFileSync("supabase/migrations/20261222160000_invoice_repeat_rules.sql", "utf8");
const weeksRules = readFileSync("supabase/migrations/20261223120000_invoice_repeat_weeks.sql", "utf8");
const base = readFileSync("supabase/migrations/20261215013000_customer_invoice_repeats.sql", "utf8");

test("the next date keeps the first day and clamps a short month", () => {
  assert.equal(repeatNextDate("monthly", "2024-01-31", "2024-01-31"), "2024-02-29");
  assert.equal(repeatNextDate("monthly", "2026-01-31", "2026-01-31"), "2026-02-28");
  assert.equal(repeatNextDate("monthly", "2024-02-29", "2024-01-31"), "2024-03-31");
  assert.equal(repeatNextDate("monthly", "2028-02-29", "2028-02-29"), "2028-03-29");
  assert.equal(repeatNextDate("weekly", "2026-12-28", "2026-12-28"), "2027-01-04");
  assert.equal(repeatNextDate("quarterly", "2026-11-30", "2026-11-30"), "2027-02-28");
  assert.equal(repeatNextDate("yearly", "2028-02-29", "2028-02-29"), "2029-02-28");
});

test("every N weeks adds 7 x N days and says so", () => {
  assert.equal(repeatNextDate("weeks", "2026-12-28", "2026-12-28", 2), "2027-01-11");
  assert.equal(repeatNextDate("weeks", "2026-12-28", "2026-12-28", 3), "2027-01-18");
  assert.equal(repeatNextDate("weeks", "2026-12-28", "2026-12-28"), "2027-01-04");
  assert.equal(
    repeatSummaryWords({
      frequency: "weeks",
      nextDate: "2027-01-22",
      state: "active",
      copiesMade: 0,
      endsAfter: null,
      intervalWeeks: 3,
    }),
    "Repeats every 3 weeks. Next copy on 2027-01-22.",
  );
  assert.ok(
    repeatRuleWords({
      customerName: "Acme",
      totalCents: 120000,
      currency: "USD",
      frequency: "weeks",
      firstDate: "2026-12-28",
      intervalWeeks: 2,
    }).endsWith("every 2 weeks on Monday."),
  );
  // The database uses the same rule, and keeps the other choices as they were.
  assert.ok(weeksRules.includes("return p_from + (7 * v_weeks);"));
  assert.ok(weeksRules.includes("if p_frequency = 'weekly' then\n    return p_from + 7;"));
  assert.ok(weeksRules.includes("interval_weeks between 1 and 52"));
  assert.ok(weeksRules.includes("'weekly', 'weeks', 'monthly', 'quarterly', 'yearly'"));
  assert.ok(weeksRules.includes("p_interval_weeks integer default 1"));
  // The generator and the resume both pass the week count, or the maths is lost.
  assert.equal(
    weeksRules.split("v_repeat.first_date, v_repeat.interval_weeks").length - 1,
    2,
  );
  assert.ok(INVOICE_REPEAT.badWeeks.includes("1 to 52"));
});

test("the quiet line says the rule, the next copy and the count", () => {
  assert.equal(
    repeatSummaryWords({
      frequency: "monthly",
      nextDate: "2027-01-22",
      state: "active",
      copiesMade: 0,
      endsAfter: null,
    }),
    "Repeats monthly. Next copy on 2027-01-22.",
  );
  assert.equal(
    repeatSummaryWords({
      frequency: "weekly",
      nextDate: "2026-12-28",
      state: "active",
      copiesMade: 3,
      endsAfter: 12,
    }),
    "Repeats weekly. Next copy on 2026-12-28. 3 copies made.",
  );
  assert.equal(
    repeatSummaryWords({
      frequency: "monthly",
      nextDate: "2027-01-22",
      state: "paused",
      copiesMade: 1,
      endsAfter: null,
    }),
    "Repeats monthly. Paused. 1 copy made.",
  );
  assert.equal(
    repeatSummaryWords({
      frequency: "monthly",
      nextDate: "2027-01-22",
      state: "stopped",
      copiesMade: 6,
      endsAfter: 6,
    }),
    "Repeats monthly. Stopped after 6 copies. 6 copies made.",
  );
  assert.equal(INVOICE_REPEAT.press, "Repeat this invoice");
});

test("one copy per period, never a sent one", () => {
  assert.ok(base.includes("unique (repeat_id, period_date)"));
  assert.ok(base.includes("on conflict (repeat_id, period_date) do nothing"));
  assert.ok(base.includes("'draft',"));
  assert.ok(base.includes("v_repeat.currency,\n          v_note,\n          'draft',"));
  assert.ok(rules.includes("on conflict (repeat_id, period_date) do nothing"));
});

test("a paused rule is skipped, and a void or gone invoice pauses it", () => {
  assert.ok(rules.includes("where state = 'active' and next_date <= v_today"));
  assert.ok(rules.includes("The business is not active. The repeat is paused."));
  assert.ok(
    rules.includes(
      "The source invoice is void. Resume the repeat after you choose a valid invoice.",
    ),
  );
  assert.ok(
    rules.includes("The source invoice is gone. Set up the repeat again from a saved invoice."),
  );
  assert.ok(
    rules.includes("The source invoice has no lines. Add lines to the repeat, then resume it."),
  );
  assert.ok(rules.includes("set state = 'paused',"));
});

test("the last copy stops the rule and counts the copies", () => {
  assert.ok(rules.includes("v_repeat.copies_made >= v_repeat.ends_after"));
  assert.ok(rules.includes("set state = 'stopped', stopped_at = coalesce(stopped_at, now())"));
  assert.ok(rules.includes("set copies_made = copies_made + 1"));
  assert.ok(rules.includes("ends_after between 1 and 999"));
  // The loop stops before it makes a copy past the limit.
  const guard = rules.indexOf("-- The last copy already exists");
  const make = rules.indexOf("v_run_id := null;");
  assert.ok(guard > 0 && make > guard);
});

test("the copy keeps the customer, note, lines, prices, currency and gap", () => {
  assert.ok(rules.includes("v_repeat.currency,"));
  assert.ok(rules.includes("v_repeat.note"));
  assert.ok(
    rules.includes("v_gap := greatest(coalesce(v_source.due_date - v_source.issue_date, 14), 0);"),
  );
  assert.ok(rules.includes("v_period + v_gap"));
  assert.ok(rules.includes("rl.description, rl.quantity,"));
  assert.ok(rules.includes("rl.unit_price_cents, rl.amount_cents, rl.position"));
  assert.ok(rules.includes("insert into public.activity_log"));
  assert.ok(rules.includes("'invoice.repeated'"));
});

test("the copy reaches the Activity page and the contact Timeline", () => {
  const activity = readFileSync("lib/activity.ts", "utf8");
  const timeline = readFileSync("lib/db/contact-timeline.ts", "utf8");
  assert.ok(activity.includes('"invoice.repeated"'));
  assert.ok(activity.includes("made a repeat draft invoice"));
  assert.ok(weeksRules.includes("v_contact_id := v_repeat.contact_id;"));
  assert.ok(weeksRules.includes("tenant_id, number, company_id, contact_id, quote_id,"));
  assert.match(timeline, /\.from\("customer_invoices"\)/);
  assert.ok(timeline.includes('.eq("contact_id", contactId)'));
  assert.ok(timeline.includes('row.state === "draft"'));
});
