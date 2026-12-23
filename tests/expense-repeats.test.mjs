import { afterAll, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

import { nextRepeatDate, repeatPeriod } from "../lib/expenses.ts";

const PURITY = () => {};

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

test("the repeat lands on the same day, or the month's last day", () => {
  assert.equal(repeatPeriod("2026-12-23", 1), "2027-01-23");
  assert.equal(repeatPeriod("2026-12-31", 1), "2027-01-31");
  assert.equal(repeatPeriod("2027-01-31", 1), "2027-02-28");
  assert.equal(repeatPeriod("2026-12-23", 12), "2027-12-23");
  assert.equal(nextRepeatDate("2026-12-23", "2027-01-23"), "2027-02-23");
  assert.equal(nextRepeatDate("2027-01-31", "2027-02-28"), "2027-03-31");
});

if (!url || !serviceKey) {
  console.log("SKIP expense-repeats test: Supabase environment is not set.");
} else {
  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const stamp = Date.now();
  let sequence = 0;
  let tenantId;
  let contactId;
  const made = [];
  const tenants = [];

  async function makeTenant() {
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
        currency_code: "PHP",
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

  async function makeExpense(input) {
    const { data, error } = await service
      .from("expenses")
      .insert({
        tenant_id: tenantId,
        currency: "PHP",
        category: "hosting",
        paid_to: `Host Co ${stamp}`,
        amount_cents: 250050,
        note: "Same bill every month",
        repeat_monthly: true,
        ...input,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    made.push(data.id);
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
      .select("id, spent_on, paid_to, amount_cents, currency, category, project_id, contact_id, note, receipt_key, receipt_name, repeat_monthly, repeat_source_id")
      .eq("repeat_source_id", expenseId)
      .order("spent_on", { ascending: true });
    assert.equal(error, null, String(error));
    return data;
  }

  async function setup() {
    tenantId = await makeTenant();
    const person = await service
      .from("contacts")
      .insert({ tenant_id: tenantId, name: `Ada ${stamp}`, phone: `+6391${stamp % 10000000}`, source: "manual" })
      .select("id")
      .single();
    assert.equal(person.error, null, String(person.error));
    contactId = person.data.id;
  }

  test("a monthly expense makes one copy per month, and a second run makes none", async () => {
    await setup();
    const original = await makeExpense({ spent_on: "2026-12-23", contact_id: contactId });

    await runGenerator("2027-01-31");
    await runGenerator("2027-01-31");

    const copies = await copiesOf(original);
    assert.equal(copies.length, 1);
    assert.equal(copies[0].spent_on, "2027-01-23");
    assert.equal(copies[0].paid_to, `Host Co ${stamp}`);
    assert.equal(Number(copies[0].amount_cents), 250050);
    assert.equal(copies[0].currency, "PHP");
    assert.equal(copies[0].category, "hosting");
    assert.equal(copies[0].contact_id, contactId);
    assert.equal(copies[0].note, "Same bill every month");
    assert.equal(copies[0].repeat_monthly, false);
    assert.equal(copies[0].receipt_key, null, "a copy starts without a receipt");
    assert.equal(copies[0].receipt_name, null);

    const { data: activity } = await service
      .from("activity_log")
      .select("action, target_type, target_id, target_label")
      .eq("tenant_id", tenantId)
      .eq("target_id", copies[0].id);
    assert.equal(activity.length, 1, "one activity row per copy");
    assert.equal(activity[0].action, "expense.added");
    assert.equal(activity[0].target_type, "expense");
    assert.equal(activity[0].target_label, `Host Co ${stamp}`);
  });

  test("a day that a short month does not have lands on its last day", async () => {
    tenantId = await makeTenant();
    const original = await makeExpense({ spent_on: "2027-01-31", repeat_monthly: true });
    await runGenerator("2027-03-05");
    const copies = await copiesOf(original);
    assert.deepEqual(
      copies.map((row) => row.spent_on),
      ["2027-02-28"],
    );
    await runGenerator("2027-04-30");
    const later = await copiesOf(original);
    assert.deepEqual(
      later.map((row) => row.spent_on),
      ["2027-02-28", "2027-03-31", "2027-04-30"],
      "a month without the day uses its last day",
    );
  });

  test("switching the repeat off stops it", async () => {
    tenantId = await makeTenant();
    const original = await makeExpense({ spent_on: "2026-12-10", repeat_monthly: true });
    await runGenerator("2027-01-15");
    assert.equal((await copiesOf(original)).length, 1);
    const off = await service.from("expenses").update({ repeat_monthly: false }).eq("id", original);
    assert.equal(off.error, null, String(off.error));
    await runGenerator("2027-03-15");
    assert.equal((await copiesOf(original)).length, 1, "a switch that is off makes no more copies");
  });

  test("deleting the original stops it and keeps the copies", async () => {
    tenantId = await makeTenant();
    const original = await makeExpense({ spent_on: "2026-12-10", repeat_monthly: true });
    await runGenerator("2027-01-15");
    const before = await copiesOf(original);
    assert.equal(before.length, 1);
    const removed = await service.from("expenses").delete().eq("id", original);
    assert.equal(removed.error, null, String(removed.error));
    await runGenerator("2027-03-15");
    await runGenerator("2027-05-15");
    const { data: left } = await service
      .from("expenses")
      .select("id")
      .eq("tenant_id", tenantId);
    assert.equal(left.length, 1, "a deleted original makes no more copies");
    const { data: kept } = await service.from("expenses").select("id").eq("id", before[0].id);
    assert.equal(kept.length, 1, "the copy that already exists stays");
  });

  test("a copy never carries the repeat switch, and never starts repeating", async () => {
    tenantId = await makeTenant();
    const original = await makeExpense({ spent_on: "2026-12-10", repeat_monthly: true });
    await runGenerator("2027-01-15");
    const copies = await copiesOf(original);
    assert.equal(copies.length, 1);
    const copyId = copies[0].id;

    const ticked = await service
      .from("expenses")
      .update({ repeat_monthly: true })
      .eq("id", copyId);
    assert.notEqual(ticked.error, null, "the database refuses the switch on a copy");

    const removed = await service.from("expenses").delete().eq("id", original);
    assert.equal(removed.error, null, String(removed.error));
    const { data: orphan } = await service
      .from("expenses")
      .select("repeat_source_id, repeat_monthly")
      .eq("id", copyId)
      .single();
    assert.equal(orphan.repeat_source_id, null);
    assert.equal(orphan.repeat_monthly, false, "the copy is not a source, even after the delete");

    await runGenerator("2027-05-15");
    const { data: later } = await service
      .from("expenses")
      .select("id")
      .eq("repeat_source_id", copyId);
    assert.equal(later.length, 0, "the old copy starts no repeats");
  });

  test("a plain expense without the switch makes no copy", async () => {
    tenantId = await makeTenant();
    const plain = await makeExpense({ spent_on: "2026-12-10", repeat_monthly: false });
    await runGenerator("2027-06-30");
    assert.equal((await copiesOf(plain)).length, 0);
    const { data: originals } = await service
      .from("expenses")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("repeat_source_id", plain);
    assert.equal(originals.length, 0);
  });
}
