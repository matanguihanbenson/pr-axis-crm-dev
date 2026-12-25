import { test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * The business allowance belongs to the account: the plan number comes from the
 * best plan among the businesses an owner owns, so an owner who holds an Agency
 * business and a Growth business gets the Agency allowance no matter which one
 * they are standing in. A one-business owner keeps their plan's number.
 *
 * Every case runs inside one transaction that is rolled back, so the shared dev
 * database is never left with test businesses and no cleanup can be missed.
 * The RPCs run as `authenticated` with a request claim, which is the context
 * PostgREST gives them.
 */

const databaseUrl = databaseUrlFromEnv();
if (!databaseUrl) {
  console.log("SKIP business limit test: the database URL is not set.");
  process.exit(0);
}

const db = connectDatabase(databaseUrl);
const ROLLBACK = Symbol("rollback");
const stamp = `${process.pid}-${Math.floor(performance.now())}`;

async function rolledBack(fn) {
  let result;
  try {
    await db.begin(async (tx) => {
      await tx.unsafe(
        readFileSync("supabase/migrations/20261225120000_business_limit_account.sql", "utf8"),
      );
      await tx`
        insert into public.system_settings (key, value)
        values ('business_limit_starter', '1'),
               ('business_limit_crm_system', '3'),
               ('business_limit_full_automate', '10')
        on conflict (key) do update set value = excluded.value
      `;
      result = await fn(tx);
      throw ROLLBACK;
    });
  } catch (error) {
    if (error !== ROLLBACK) throw error;
  }
  return result;
}

async function makeTenant(tx, label, plan) {
  const [row] = await tx`
    insert into public.tenants (
      business_name, slug, status, plan, provider, timezone, currency_code,
      contact_name, contact_email, contact_phone, notify_email, notify_phone
    )
    values (
      ${`Limit QA ${label} ${stamp}`}, ${`limit-qa-${label}-${stamp}`}, 'active', ${plan},
      'plivo', 'Asia/Manila', 'USD', ${`Owner ${label}`},
      ${`limit-${label}-${stamp}@example.com`}, '+15550101212',
      ${`limit-alerts-${label}-${stamp}@example.com`}, '+15550101313'
    )
    returning *
  `;
  return row;
}

async function makeOwner(tx, ownedTenants, label) {
  const id = crypto.randomUUID();
  const email = `limit-owner-${label}-${stamp}@example.com`;
  await tx`
    insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at)
    values (
      ${id}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
      ${email}, now(), now()
    )
  `;
  for (const tenant of ownedTenants) {
    await tx`
      insert into public.tenant_members (user_id, tenant_id, role)
      values (${id}, ${tenant.id}, 'client_admin')
    `;
  }
  await tx`
    insert into public.profiles (id, tenant_id, active_tenant_id, email, full_name, role)
    values (
      ${id}, ${ownedTenants[0].id}, ${ownedTenants[0].id}, ${email},
      ${`Owner ${label}`}, 'client_admin'
    )
    on conflict (id) do update set active_tenant_id = excluded.active_tenant_id
  `;
  return { id, email };
}

/** The business the owner stands in, which is what the RPCs read. */
async function standIn(tx, userId, tenantId) {
  await tx`
    update public.profiles
    set tenant_id = ${tenantId}, active_tenant_id = ${tenantId}
    where id = ${userId}
  `;
}

/** Runs one RPC as the signed-in owner, the way PostgREST would. */
async function asOwner(tx, userId, fn) {
  await tx.unsafe("set local role authenticated");
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: "authenticated" })}, true)`;
  try {
    return await fn();
  } finally {
    await tx.unsafe("reset role");
  }
}

async function addState(tx, userId) {
  const [row] = await asOwner(tx, userId, () => tx`select public.business_add_state() as state`);
  return row.state;
}

async function createBusiness(tx, userId, name, slug) {
  return asOwner(tx, userId, async () => {
    // A refusal raises, and an aborted transaction refuses every later read,
    // so the expected refusal is taken inside its own savepoint.
    await tx.unsafe("savepoint business_try");
    try {
      const [row] = await tx`
        select public.create_business(${name}, ${slug}, '{}'::text[], '[]'::jsonb, null, null) as created
      `;
      await tx.unsafe("release savepoint business_try");
      return { created: row.created, error: null };
    } catch (error) {
      await tx.unsafe("rollback to savepoint business_try");
      return { created: null, error };
    }
  });
}

test("the same owner gets the Agency allowance from either business", async () => {
  const state = await rolledBack(async (tx) => {
    const agency = await makeTenant(tx, "agency", "full_automate");
    const growth = await makeTenant(tx, "growth", "crm_system");
    const owner = await makeOwner(tx, [agency, growth], "two");

    await standIn(tx, owner.id, growth.id);
    const fromGrowth = await addState(tx, owner.id);
    await standIn(tx, owner.id, agency.id);
    const fromAgency = await addState(tx, owner.id);
    return { fromGrowth, fromAgency };
  });

  assert.equal(state.fromGrowth.limit_plan, "full_automate");
  assert.equal(state.fromAgency.limit_plan, "full_automate");
  assert.equal(state.fromGrowth.active_plan, "crm_system");
  assert.equal(state.fromAgency.active_plan, "full_automate");
  assert.equal(state.fromGrowth.limit, 10);
  assert.equal(state.fromAgency.limit, 10);
  assert.equal(state.fromGrowth.owned, 2);
  assert.equal(state.fromGrowth.available, 8);
  assert.equal(state.fromAgency.available, 8);
});

test("the refusal is the same in both businesses, with and without a slot", async () => {
  const run = await rolledBack(async (tx) => {
    const agency = await makeTenant(tx, "agency", "full_automate");
    const growth = await makeTenant(tx, "growth", "crm_system");
    const owner = await makeOwner(tx, [agency, growth], "two");
    await tx`
      update public.system_settings set value = '2'
      where key = 'business_limit_full_automate'
    `;

    await standIn(tx, owner.id, growth.id);
    const growthState = await addState(tx, owner.id);
    const growthTry = await createBusiness(
      tx,
      owner.id,
      `Limit refused growth ${stamp}`,
      `limit-refused-growth-${stamp}`,
    );
    await standIn(tx, owner.id, agency.id);
    const agencyState = await addState(tx, owner.id);
    const agencyTry = await createBusiness(
      tx,
      owner.id,
      `Limit refused agency ${stamp}`,
      `limit-refused-agency-${stamp}`,
    );
    const [{ count: refusedWrites }] = await tx`
      select count(*)::int as count from public.tenants
      where slug in (${`limit-refused-growth-${stamp}`}, ${`limit-refused-agency-${stamp}`})
    `;

    await asOwner(tx, owner.id, () =>
      tx`select public.add_business_slot(${crypto.randomUUID()}::uuid) as slot`,
    );

    await standIn(tx, owner.id, growth.id);
    const growthWithSlot = await addState(tx, owner.id);
    await standIn(tx, owner.id, agency.id);
    const agencyWithSlot = await addState(tx, owner.id);

    await standIn(tx, owner.id, growth.id);
    const used = await createBusiness(
      tx,
      owner.id,
      `Limit slot business ${stamp}`,
      `limit-slot-business-${stamp}`,
    );
    const afterAdd = await addState(tx, owner.id);
    return {
      growthState,
      agencyState,
      growthError: growthTry.error?.message,
      agencyError: agencyTry.error?.message,
      refusedWrites,
      growthWithSlot,
      agencyWithSlot,
      used,
      afterAdd,
    };
  });

  assert.equal(run.growthState.limit, 2);
  assert.equal(run.agencyState.limit, 2);
  assert.equal(run.growthState.available, 0);
  assert.equal(run.agencyState.available, 0);
  assert.equal(run.growthError, run.agencyError);
  assert.match(String(run.growthError), /CRM_BUSINESS_LIMIT_REACHED/);
  assert.equal(run.refusedWrites, 0, "a refused add writes nothing");

  assert.equal(run.growthWithSlot.available, 1);
  assert.equal(run.agencyWithSlot.available, 1);
  assert.equal(run.growthWithSlot.slots, 1);
  assert.equal(run.agencyWithSlot.slots, 1);

  assert.equal(run.used.error, null, String(run.used.error));
  assert.equal(run.used.created.used_slot, true);
  assert.equal(run.afterAdd.owned, 3);
  assert.equal(run.afterAdd.available, 0, "three owned, two included, one slot used");
});

test("a one-business owner keeps their own plan's allowance", async () => {
  const run = await rolledBack(async (tx) => {
    const starter = await makeTenant(tx, "starter", "starter");
    const owner = await makeOwner(tx, [starter], "one");
    await standIn(tx, owner.id, starter.id);
    const state = await addState(tx, owner.id);
    const refused = await createBusiness(
      tx,
      owner.id,
      `Limit starter ${stamp}`,
      `limit-starter-${stamp}`,
    );
    return { state, error: refused.error?.message };
  });

  assert.equal(run.state.limit_plan, "starter");
  assert.equal(run.state.limit, 1);
  assert.equal(run.state.owned, 1);
  assert.equal(run.state.available, 0);
  assert.match(String(run.error), /CRM_BUSINESS_LIMIT_REACHED/);
});

test("the refusal sentence names the plan the allowance came from", async () => {
  const { businessLimitSentence } = await import("@/lib/business-words");
  const { PLAN_LABEL } = await import("@/lib/plans");

  const state = await rolledBack(async (tx) => {
    const agency = await makeTenant(tx, "agency", "full_automate");
    const growth = await makeTenant(tx, "growth", "crm_system");
    const owner = await makeOwner(tx, [agency, growth], "two");
    await tx`
      update public.system_settings set value = '3'
      where key = 'business_limit_full_automate'
    `;
    await standIn(tx, owner.id, growth.id);
    return addState(tx, owner.id);
  });

  const sentence = businessLimitSentence(state.limit, 2500, 1500, {
    label: PLAN_LABEL[state.limit_plan],
    nextLabel: null,
    nextLimit: null,
  });
  assert.match(sentence, /^You have used all 3 businesses on Agency;/);
  assert.match(sentence, /add a slot for \$25 once and \$15 a month/);

  const actions = readFileSync("lib/auth/business-actions.ts", "utf8");
  assert.match(actions, /state\.data\.limitPlan/);
  assert.match(actions, /PLAN_LABEL\[plan\]/);
});
