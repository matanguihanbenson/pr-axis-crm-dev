import { afterAll, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";
import {
  EXPENSE_REPEAT,
  EXPENSE_REPEAT_RULES,
  expenseRepeatDayWords,
  expenseRepeatLine,
  expenseRepeatNextDate,
  expenseRepeatNextDue,
  isExpenseRepeatRule,
} from "../lib/expenses.ts";

test("each rule steps by its own months and a short month uses its last day", () => {
  assert.equal(expenseRepeatNextDate("2026-01-05", "monthly", 0), "2026-02-05");
  assert.equal(expenseRepeatNextDate("2026-01-05", "quarterly", 0), "2026-04-05");
  assert.equal(expenseRepeatNextDate("2026-01-05", "yearly", 0), "2027-01-05");
  assert.equal(expenseRepeatNextDate("2026-01-05", "monthly", 2), "2026-04-05");
  assert.equal(expenseRepeatNextDate("2026-01-05", "quarterly", 1), "2026-07-05");
  assert.equal(expenseRepeatNextDate("2026-01-05", "none", 0), null);

  // A 31 never drifts: every period is counted from the anchor day.
  assert.equal(expenseRepeatNextDate("2026-01-31", "monthly", 0), "2026-02-28");
  assert.equal(expenseRepeatNextDate("2026-01-31", "monthly", 1), "2026-03-31");
  assert.equal(expenseRepeatNextDate("2026-01-31", "monthly", 2), "2026-04-30");
  assert.equal(expenseRepeatNextDate("2028-01-31", "monthly", 0), "2028-02-29");
  assert.equal(expenseRepeatNextDate("2026-02-28", "yearly", 0), "2027-02-28");
});

test("the next due day is the first one after today, with its count", () => {
  assert.deepEqual(expenseRepeatNextDue("2026-01-05", "monthly", 0, "2026-01-04"), {
    date: "2026-02-05",
    index: 0,
  });
  assert.deepEqual(expenseRepeatNextDue("2026-01-05", "monthly", 0, "2026-03-06"), {
    date: "2026-04-05",
    index: 2,
  });
  assert.deepEqual(expenseRepeatNextDue("2026-01-15", "quarterly", 0, "2026-05-01"), {
    date: "2026-07-15",
    index: 1,
  });
  assert.deepEqual(expenseRepeatNextDue("2026-01-31", "monthly", 0, "2026-02-28"), {
    date: "2026-03-31",
    index: 1,
  });
  assert.equal(expenseRepeatNextDue("2026-01-05", "none", 0, "2026-03-01"), null);
});

test("the row line says the rule, the next day or stopped", () => {
  assert.equal(
    expenseRepeatLine("monthly", "2027-01-15", false),
    "Repeats every month. Next one on 15 January.",
  );
  assert.equal(
    expenseRepeatLine("quarterly", "2026-04-05", false),
    "Repeats every 3 months. Next one on 5 April.",
  );
  assert.equal(
    expenseRepeatLine("yearly", "2027-01-05", false),
    "Repeats every year. Next one on 5 January.",
  );
  assert.equal(expenseRepeatLine("monthly", null, true), "Repeats stopped");
  assert.equal(expenseRepeatLine("none", null, false), "Repeats does not repeat.");
  assert.equal(expenseRepeatDayWords("2026-12-05"), "5 December");
  assert.equal(EXPENSE_REPEAT_RULES.length, 4);
  assert.equal(EXPENSE_REPEAT.label, "Repeat");
  assert.deepEqual(
    EXPENSE_REPEAT_RULES.map((rule) => rule.label),
    ["Does not repeat", "Every month", "Every 3 months", "Every year"],
  );
  assert.equal(isExpenseRepeatRule("weekly"), false);
  assert.equal(isExpenseRepeatRule("quarterly"), true);
});

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = process.env.DATABASE_URL ?? process.env.SUPABASE_DB_URL;

if (!url || !serviceKey) {
  console.log("SKIP expense-repeats test: Supabase environment is not set.");
} else {
  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const stamp = Date.now();
  let sequence = 0;
  const tenants = [];

  async function makeTenant(currency = "PHP") {
    sequence += 1;
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Expense repeats QA ${stamp} ${sequence}`,
        slug: `expense-repeats-qa-${stamp}-${sequence}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "Asia/Manila",
        currency_code: currency,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  afterAll(async () => {
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  async function makeExpense(tenantId, input) {
    const { data, error } = await service
      .from("expenses")
      .insert({
        tenant_id: tenantId,
        currency: "PHP",
        category: "hosting",
        paid_to: `Host Co ${stamp}`,
        amount_cents: 250050,
        note: "Same bill every month",
        ...input,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function runGenerator(day) {
    const { data, error } = await service.rpc("generate_due_expense_repeats", { p_today: day });
    assert.equal(error, null, String(error));
    return Number(data);
  }

  async function copiesOf(expenseId) {
    const { data, error } = await service
      .from("expenses")
      .select(
        "id, spent_on, paid_to, amount_cents, currency, category, note, receipt_key, repeat_rule, repeat_monthly, repeat_source_id",
      )
      .eq("repeat_source_id", expenseId)
      .order("spent_on", { ascending: true });
    assert.equal(error, null, String(error));
    return data;
  }

  test("a monthly repeat makes one copy per month, twice run makes none more", async () => {
    const tenantId = await makeTenant();
    const original = await makeExpense(tenantId, {
      spent_on: "2026-12-23",
      repeat_rule: "monthly",
      repeat_anchor: "2026-12-23",
    });

    assert.equal(await runGenerator("2027-01-31"), 1);
    assert.equal(await runGenerator("2027-01-31"), 0, "a second run on the same day copies nothing");

    const copies = await copiesOf(original);
    assert.equal(copies.length, 1);
    assert.equal(copies[0].spent_on, "2027-01-23");
    assert.equal(copies[0].paid_to, `Host Co ${stamp}`);
    assert.equal(Number(copies[0].amount_cents), 250050);
    assert.equal(copies[0].currency, "PHP");
    assert.equal(copies[0].category, "hosting");
    assert.equal(copies[0].note, "Same bill every month");
    assert.equal(copies[0].receipt_key, null, "a copy starts without a receipt");
    assert.equal(copies[0].repeat_rule, "none");
    assert.equal(copies[0].repeat_monthly, false, "the mirror column follows the rule");

    const { data: activity } = await service
      .from("activity_log")
      .select("action, target_type, target_id, target_label")
      .eq("tenant_id", tenantId)
      .eq("target_id", copies[0].id);
    assert.equal(activity.length, 1);
    assert.equal(activity[0].action, "expense.added");
    assert.equal(activity[0].target_type, "expense");
  });

  test("every 3 months and every year follow their own step", async () => {
    const tenantId = await makeTenant();
    const quarterly = await makeExpense(tenantId, {
      spent_on: "2026-01-15",
      repeat_rule: "quarterly",
      repeat_anchor: "2026-01-15",
    });
    const yearly = await makeExpense(tenantId, {
      spent_on: "2026-03-01",
      repeat_rule: "yearly",
      repeat_anchor: "2026-03-01",
      paid_to: `Yearly Co ${stamp}`,
    });

    await runGenerator("2026-05-01");
    assert.deepEqual((await copiesOf(quarterly)).map((row) => row.spent_on), ["2026-04-15"]);
    assert.equal((await copiesOf(yearly)).length, 0, "the year has not turned");

    await runGenerator("2026-12-31");
    assert.deepEqual(
      (await copiesOf(quarterly)).map((row) => row.spent_on),
      ["2026-04-15", "2026-07-15", "2026-10-15"],
    );
    assert.equal((await copiesOf(yearly)).length, 0, "the year has not turned yet");

    await runGenerator("2027-03-05");
    assert.equal((await copiesOf(yearly)).length, 1, "one copy on the same day next year");
    assert.equal((await copiesOf(yearly))[0].spent_on, "2027-03-01");
  });

  test("a 31 lands on the last day of each short month", async () => {
    const tenantId = await makeTenant();
    const original = await makeExpense(tenantId, {
      spent_on: "2027-01-31",
      repeat_rule: "monthly",
      repeat_anchor: "2027-01-31",
    });
    await runGenerator("2027-04-30");
    assert.deepEqual(
      (await copiesOf(original)).map((row) => row.spent_on),
      ["2027-02-28", "2027-03-31", "2027-04-30"],
    );
    await runGenerator("2027-05-31");
    assert.deepEqual(
      (await copiesOf(original)).map((row) => row.spent_on),
      ["2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"],
    );
  });

  test("a stopped repeat makes no copies, and a restart continues after today only", async () => {
    const tenantId = await makeTenant();
    const original = await makeExpense(tenantId, {
      spent_on: "2026-12-10",
      repeat_rule: "monthly",
      repeat_anchor: "2026-12-10",
    });
    await runGenerator("2027-01-15");
    assert.equal((await copiesOf(original)).length, 1);

    const stopped = await service
      .from("expenses")
      .update({ repeat_stopped_at: new Date().toISOString() })
      .eq("id", original);
    assert.equal(stopped.error, null, String(stopped.error));
    await runGenerator("2027-04-15");
    assert.equal((await copiesOf(original)).length, 1, "a stopped repeat copies nothing");

    // The restart press skips the missed days and keeps the same day of the month.
    const { data: row } = await service
      .from("expenses")
      .select("repeat_anchor, repeat_rule, repeat_index, spent_on")
      .eq("id", original)
      .single();
    const due = expenseRepeatNextDue(row.repeat_anchor ?? row.spent_on, row.repeat_rule, row.repeat_index, "2027-04-15");
    const restarted = await service
      .from("expenses")
      .update({ repeat_stopped_at: null, repeat_index: due.index })
      .eq("id", original);
    assert.equal(restarted.error, null, String(restarted.error));

    await runGenerator("2027-04-15");
    assert.equal((await copiesOf(original)).length, 1, "the missed days are not backfilled");
    await runGenerator("2027-05-15");
    const after = await copiesOf(original);
    assert.deepEqual(after.map((copy) => copy.spent_on), ["2027-01-10", "2027-05-10"]);
  });

  test("a copy never carries a rule, and its old original starts no second line", async () => {
    const tenantId = await makeTenant();
    const original = await makeExpense(tenantId, {
      spent_on: "2026-12-10",
      repeat_rule: "monthly",
      repeat_anchor: "2026-12-10",
    });
    await runGenerator("2027-01-15");
    const copyId = (await copiesOf(original))[0].id;

    const ticked = await service.from("expenses").update({ repeat_rule: "monthly" }).eq("id", copyId);
    assert.notEqual(ticked.error, null, "the database refuses a rule on a copy");

    await service.from("expenses").delete().eq("id", original);
    await runGenerator("2027-05-15");
    const { data: later } = await service.from("expenses").select("id").eq("repeat_source_id", copyId);
    assert.equal(later.length, 0);
  });

  test("a copy that fails is logged and retried on the next run without a duplicate", async () => {
    if (!databaseUrl) {
      console.log("SKIP failed-copy retry: database url is not set.");
      return;
    }
    const db = connectDatabase(databaseUrlFromEnv());
    const tenantId = await makeTenant();
    const original = await makeExpense(tenantId, {
      spent_on: "2026-12-10",
      repeat_rule: "monthly",
      repeat_anchor: "2026-12-10",
      paid_to: `Blocked Co ${stamp}`,
    });

    // A temporary trigger stands in for any failure the copy could meet.
    await db.unsafe(`
      create or replace function public.qa_block_repeat_copy() returns trigger
      language plpgsql as $$
      begin
        if new.repeat_source_id is not null and new.paid_to = 'Blocked Co ${stamp}' then
          raise exception 'QA: the copy is blocked';
        end if;
        return new;
      end $$;
      drop trigger if exists qa_block_repeat_copy on public.expenses;
      create trigger qa_block_repeat_copy before insert on public.expenses
        for each row execute function public.qa_block_repeat_copy();
    `);

    try {
      await runGenerator("2027-01-15");
      assert.equal((await copiesOf(original)).length, 0, "the blocked copy is not saved");

      const { data: failure } = await service
        .from("activity_log")
        .select("action")
        .eq("tenant_id", tenantId)
        .eq("target_id", original);
      assert.deepEqual(failure.map((row) => row.action), ["expense.repeat_failed"], "the failure is logged");

      const { data: claims } = await service
        .from("expense_repeat_runs")
        .select("id, period_date, copy_id")
        .eq("expense_id", original);
      assert.equal(claims.length, 0, "the claim is released for the next run");
    } finally {
      await db.unsafe(`
        drop trigger if exists qa_block_repeat_copy on public.expenses;
        drop function if exists public.qa_block_repeat_copy();
      `);
      await db.end();
    }

    await runGenerator("2027-01-15");
    const after = await copiesOf(original);
    assert.equal(after.length, 1, "the next run makes the copy once");
    assert.equal(after[0].spent_on, "2027-01-10");
  });

  test("a copy counts once in the category totals and in the money block", async () => {
    const tenantId = await makeTenant();
    const original = await makeExpense(tenantId, {
      spent_on: "2026-11-10",
      repeat_rule: "monthly",
      repeat_anchor: "2026-11-10",
      amount_cents: 100000,
    });
    await runGenerator("2026-12-31");

    const { data: copies } = await service
      .from("expenses")
      .select("spent_on, amount_cents, currency")
      .eq("repeat_source_id", original);
    assert.equal(copies.length, 1);

    const { data: monthTotals, error: monthError } = await service
      .from("expense_month_category_totals")
      .select("month_start, currency, total_cents, row_count")
      .eq("tenant_id", tenantId)
      .eq("currency", "PHP")
      .order("month_start", { ascending: true });
    assert.equal(monthError, null, String(monthError));
    assert.deepEqual(
      monthTotals.map((row) => [String(row.month_start).slice(0, 10), Number(row.total_cents), Number(row.row_count)]),
      [
        ["2026-11-01", 100000, 1],
        ["2026-12-01", 100000, 1],
      ],
      "the original and its copy are one expense each, not a doubled amount",
    );

    const { data: money, error: moneyError } = await service.rpc("reports_money_summary", {
      p_tenant: tenantId,
      p_from: "2026-12-01",
      p_to: "2026-12-31",
    });
    assert.equal(moneyError, null, String(moneyError));
    assert.deepEqual(money.rows, [
      { currency: "PHP", in_cents: 0, in_count: 0, out_cents: 100000, out_count: 1 },
    ]);
  });

  test("the Recurring strip counts the rules that still run, at a monthly value", async () => {
    const tenantId = await makeTenant();
    await makeExpense(tenantId, {
      spent_on: "2026-12-01",
      repeat_rule: "monthly",
      repeat_anchor: "2026-12-01",
      amount_cents: 30000,
    });
    await makeExpense(tenantId, {
      spent_on: "2026-12-01",
      repeat_rule: "quarterly",
      repeat_anchor: "2026-12-01",
      amount_cents: 90000,
    });
    await makeExpense(tenantId, {
      spent_on: "2026-12-01",
      repeat_rule: "yearly",
      repeat_anchor: "2026-12-01",
      amount_cents: 120000,
    });
    await makeExpense(tenantId, {
      spent_on: "2026-12-01",
      repeat_rule: "monthly",
      repeat_anchor: "2026-12-01",
      amount_cents: 70000,
      repeat_stopped_at: new Date().toISOString(),
    });

    const { data, error } = await service
      .from("expense_repeat_totals")
      .select("currency, rule_count, monthly_cents")
      .eq("tenant_id", tenantId);
    assert.equal(error, null, String(error));
    // 30000 monthly + 90000 over 3 months + 120000 over 12 months, stopped rule off.
    assert.deepEqual(data, [{ currency: "PHP", rule_count: 3, monthly_cents: 70000 }]);
  });
}
