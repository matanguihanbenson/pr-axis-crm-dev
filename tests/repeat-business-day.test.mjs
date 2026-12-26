import { afterAll, beforeAll, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * A repeat generator must use the business's own day, not the database's UTC
 * day. This test proves the day rule on fixed instants for a zone behind UTC and
 * one ahead of it, then proves both generators ask for that day.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !serviceKey || !databaseUrl) {
  console.log("SKIP repeat-business-day test: Supabase environment is not set.");
} else {
  const service = createClient(url, serviceKey, { auth: { persistSession: false } });
  const db = connectDatabase(databaseUrl);
  const stamp = Date.now();
  const tenants = [];

  async function makeTenant(label, timezone) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Repeat day QA ${label} ${stamp}`,
        slug: `repeat-day-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone,
        currency_code: "PHP",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  let behindId;
  let aheadId;

  beforeAll(async () => {
    // The repeat-choices migration replaces this file's generator, so both are
    // replayed in order; the older file alone still writes the generated column.
    for (const file of [
      "20261223260000_repeat_business_day.sql",
      "20261223390000_expense_repeat_choices.sql",
    ]) {
      await db.unsafe(readFileSync(`supabase/migrations/${file}`, "utf8"));
    }
    behindId = await makeTenant("behind", "America/Los_Angeles");
    aheadId = await makeTenant("ahead", "Asia/Manila");
    // PostgREST reads its function list from a cache, and the notify in the
    // migration may land after the first call in a fresh process.
    await new Promise((resolve) => setTimeout(resolve, 1500));
  });

  afterAll(async () => {
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
    await db.close();
  });

  test("one instant reads as each business's own day", async () => {
    // 17:00 UTC is still 23 Dec in Los Angeles and already 24 Dec in Manila.
    const { data: behind, error: behindError } = await service.rpc("business_day", {
      p_instant: "2026-12-23T17:00:00Z",
      p_timezone: "America/Los_Angeles",
    });
    assert.equal(behindError, null, String(behindError));
    assert.equal(behind, "2026-12-23", "a zone behind UTC keeps the earlier day");

    const { data: ahead, error: aheadError } = await service.rpc("business_day", {
      p_instant: "2026-12-23T17:00:00Z",
      p_timezone: "Asia/Manila",
    });
    assert.equal(aheadError, null, String(aheadError));
    assert.equal(ahead, "2026-12-24", "a zone ahead of UTC is already on the next day");

    const emptyZone = await service.rpc("business_day", {
      p_instant: "2026-12-23T17:00:00Z",
      p_timezone: "",
    });
    assert.equal(emptyZone.data, "2026-12-24", "a missing zone falls back to Manila");
  });

  test("business_today reads the tenant's own zone, and both generators ask for it", async () => {
    const expected = (timeZone) =>
      new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());

    for (const [tenantId, zone] of [
      [behindId, "America/Los_Angeles"],
      [aheadId, "Asia/Manila"],
    ]) {
      const { data, error } = await service.rpc("business_today", { p_tenant: tenantId });
      assert.equal(error, null, String(error));
      assert.equal(data, expected(zone), `${zone} today`);
    }

    const migration = readFileSync(
      "supabase/migrations/20261223260000_repeat_business_day.sql",
      "utf8",
    );
    const expenseBody = migration.slice(migration.indexOf("generate_due_expense_repeats"));
    const invoiceBody = migration.slice(migration.indexOf("generate_due_customer_invoice_repeats"));
    assert.match(expenseBody, /coalesce\(p_today, public\.business_today\(v_origin\.tenant_id\)\)/);
    assert.match(invoiceBody, /coalesce\(p_today, public\.business_today\(v_tenant\.id\)\)/);
    for (const body of [expenseBody, invoiceBody]) {
      assert.equal(body.includes("coalesce(p_today, current_date)"), false, "no UTC default");
    }
  });

  test("the expense generator still accepts an explicit day", async () => {
    const original = await service
      .from("expenses")
      .insert({
        tenant_id: behindId,
        spent_on: "2026-11-10",
        paid_to: `Host ${stamp}`,
        amount_cents: 1000,
        currency: "PHP",
        category: "hosting",
        repeat_rule: "monthly",
      })
      .select("id")
      .single();
    assert.equal(original.error, null, String(original.error));

    const { data, error } = await service.rpc("generate_due_expense_repeats", {
      p_today: "2026-12-10",
    });
    assert.equal(error, null, String(error));
    assert.ok(Number(data) >= 1);

    const { data: copies } = await service
      .from("expenses")
      .select("spent_on")
      .eq("repeat_source_id", original.data.id);
    assert.deepEqual(
      copies.map((row) => row.spent_on),
      ["2026-12-10"],
    );
  });
}
