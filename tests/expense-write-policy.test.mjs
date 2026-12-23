import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

mock.module("server-only", () => ({}));

/**
 * The Expenses page writes with the signed-in person's own client, so the
 * database must let that person insert, update and delete an expense of their
 * own business. It must still refuse a write that names another business. This
 * test signs in like the app does, because a service-role write hid the bug.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP expense-write-policy test: Supabase environment is not set.");
} else {
  const { listAllExpenses } = await import("@/lib/db/expenses");
  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const db = connectDatabase(databaseUrl);
  const stamp = Date.now();
  const tenants = [];
  const users = [];

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Expense write QA ${label} ${stamp}`,
        slug: `expense-write-qa-${label}-${stamp}`,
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

  async function makeOwner(tenantId) {
    const email = `expense-write-${stamp}@example.com`;
    const password = `ExpenseWrite-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({ tenant_id: tenantId, active_tenant_id: tenantId, full_name: "Owner QA" })
      .eq("id", created.data.user.id);
    assert.equal(profile.error, null, String(profile.error));
    const signed = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await signed.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, String(signIn.error));
    return signed;
  }

  let tenantA;
  let tenantB;
  let ownerA;

  beforeAll(async () => {
    // Re-apply the write policies, so the test proves the migration itself and
    // not a hand change in the hosted database. It is safe to run twice.
    await db.unsafe(
      readFileSync("supabase/migrations/20261223210000_expense_write_policies.sql", "utf8"),
    );
    await db.unsafe(readFileSync("supabase/migrations/20261223230000_expense_totals.sql", "utf8"));
    await db.unsafe(readFileSync("supabase/migrations/20261223250000_expense_month_totals.sql", "utf8"));
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    ownerA = await makeOwner(tenantA);
  });

  afterAll(async () => {
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
    await db.close();
  });

  function row(tenantId, paidTo) {
    return {
      tenant_id: tenantId,
      spent_on: "2026-12-23",
      paid_to: paidTo,
      amount_cents: 125000,
      currency: "PHP",
      category: "hosting",
    };
  }

  test("a signed-in owner adds, edits and deletes an expense of their business", async () => {
    const added = await ownerA.from("expenses").insert(row(tenantA, `Host ${stamp}`)).select("id");
    assert.equal(added.error, null, `insert refused: ${added.error?.message ?? ""}`);
    assert.equal(added.data.length, 1);
    const expenseId = added.data[0].id;

    const edited = await ownerA
      .from("expenses")
      .update({ paid_to: `Host renamed ${stamp}`, amount_cents: 99000 })
      .eq("id", expenseId)
      .select("id, paid_to, amount_cents");
    assert.equal(edited.error, null, `update refused: ${edited.error?.message ?? ""}`);
    assert.equal(edited.data.length, 1, "the owner changes the row they own");
    assert.equal(edited.data[0].paid_to, `Host renamed ${stamp}`);
    assert.equal(Number(edited.data[0].amount_cents), 99000);

    const seen = await ownerA.from("expenses").select("id").eq("id", expenseId);
    assert.equal(seen.error, null, String(seen.error));
    assert.equal(seen.data.length, 1, "the owner reads the row back");

    const removed = await ownerA.from("expenses").delete().eq("id", expenseId).select("id");
    assert.equal(removed.error, null, `delete refused: ${removed.error?.message ?? ""}`);
    assert.equal(removed.data.length, 1);

    const gone = await service.from("expenses").select("id").eq("id", expenseId);
    assert.equal(gone.data.length, 0, "the row is really gone");
  });

  test("the header total is the whole set, not the page in view", async () => {
    const tens = Array.from({ length: 30 }, (_, index) => ({
      ...row(tenantA, `Bulk ${index} ${stamp}`),
      amount_cents: 1000,
    }));
    const inserted = await ownerA.from("expenses").insert(tens).select("id");
    assert.equal(inserted.error, null, `insert refused: ${inserted.error?.message ?? ""}`);
    assert.equal(inserted.data.length, 30);

    const totals = await ownerA
      .from("expense_totals")
      .select("currency, total_cents")
      .eq("currency", "PHP");
    assert.equal(totals.error, null, String(totals.error));
    assert.equal(Number(totals.data[0].total_cents), 30000, "every row of the business counts");

    const pageOne = await ownerA
      .from("expenses")
      .select("id")
      .eq("tenant_id", tenantA)
      .range(0, 24);
    assert.equal(pageOne.data.length, 25);
  });

  test("the month cards total every row, and the export pages through all of them", async () => {
    const monthRows = await ownerA
      .from("expense_month_category_totals")
      .select("month_start, category, currency, total_cents, row_count")
      .eq("tenant_id", tenantA)
      .eq("currency", "PHP");
    assert.equal(monthRows.error, null, String(monthRows.error));
    const december = monthRows.data.filter((row) => row.month_start === "2026-12-01");
    assert.equal(
      december.reduce((sum, row) => sum + Number(row.total_cents), 0),
      30000,
      "the month adds every category row the database holds",
    );
    assert.equal(
      december.reduce((sum, row) => sum + Number(row.row_count), 0),
      30,
      "the count covers every row, not one page",
    );

    const all = await listAllExpenses(ownerA, tenantA, 7);
    assert.equal(all.ok, true, all.ok ? "" : JSON.stringify(all.error));
    if (all.ok) assert.equal(all.data.length, 30, "small pages still reach every row");
  });

  test("the same owner cannot write an expense of another business", async () => {
    const other = await service
      .from("expenses")
      .insert(row(tenantB, `Other ${stamp}`))
      .select("id")
      .single();
    assert.equal(other.error, null, String(other.error));

    const inserted = await ownerA.from("expenses").insert(row(tenantB, `Sneaky ${stamp}`)).select("id");
    assert.equal(inserted.data?.length ?? 0, 0, "a write naming another business makes no row");

    const edited = await ownerA
      .from("expenses")
      .update({ paid_to: `Changed ${stamp}` })
      .eq("id", other.data.id)
      .select("id");
    assert.equal(edited.data?.length ?? 0, 0, "another business's row is not changed");

    const removed = await ownerA.from("expenses").delete().eq("id", other.data.id).select("id");
    assert.equal(removed.data?.length ?? 0, 0, "another business's row is not deleted");

    const kept = await service.from("expenses").select("paid_to").eq("id", other.data.id).single();
    assert.equal(kept.data.paid_to, `Other ${stamp}`);
  });
}
