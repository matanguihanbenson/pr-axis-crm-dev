import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * Downgrade locking. A downgrade moves the owner's account down together,
 * keeps the active business and slot-backed businesses writable, makes the
 * businesses beyond the new limit read-only, and deletes nothing. Adding a
 * slot unlocks one read-only business. Seats over the limit are left for the
 * owner to trim, never auto-deleted.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP plan downgrade lock test: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const { changeTenantPlan, previewTenantPlanChange } = await import("@/lib/db/tenant-plan");

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = connectDatabase(databaseUrl);
const stamp = Date.now();
const tenantIds = [];
let savedGrowthLimit;
let owner;
let businesses = [];

async function makeTenant(label, plan = "full_automate") {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Downgrade QA ${label} ${stamp}`,
      slug: `downgrade-qa-${label}-${stamp}`,
      status: "active",
      plan,
      provider: "plivo",
      timezone: "UTC",
      currency_code: "USD",
      contact_name: "Downgrade Owner",
      contact_email: `downgrade-${label}-${stamp}@example.com`,
      contact_phone: "+15550101010",
      notify_email: `downgrade-alerts-${label}-${stamp}@example.com`,
      notify_phone: "+15550101011",
    })
    .select("*")
    .single();
  assert.equal(error, null, String(error));
  tenantIds.push(data.id);
  return data;
}

async function makeOwner(primaryTenant) {
  const email = `downgrade-owner-${stamp}@example.com`;
  const password = `Downgrade-${stamp}`;
  const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(created.error, null, String(created.error));
  const user = created.data.user;
  const member = await service
    .from("tenant_members")
    .insert({ user_id: user.id, tenant_id: primaryTenant.id, role: "client_admin" });
  assert.equal(member.error, null, String(member.error));
  const profile = await service
    .from("profiles")
    .update({
      email,
      full_name: "Downgrade Owner",
      tenant_id: primaryTenant.id,
      active_tenant_id: primaryTenant.id,
      role: "client_admin",
    })
    .eq("id", user.id);
  assert.equal(profile.error, null, String(profile.error));
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signed = await client.auth.signInWithPassword({ email, password });
  assert.equal(signed.error, null, String(signed.error));
  return { id: user.id, email, client };
}

beforeAll(async () => {
  await db.unsafe(readFileSync("supabase/migrations/20261215017000_payment_grace_downgrade.sql", "utf8"));

  const saved = await service
    .from("system_settings")
    .select("value")
    .eq("key", "business_limit_crm_system")
    .maybeSingle();
  assert.equal(saved.error, null, String(saved.error));
  savedGrowthLimit = saved.data?.value ?? "3";
  await service
    .from("system_settings")
    .upsert({ key: "business_limit_crm_system", value: "2" }, { onConflict: "key" });

  for (const label of ["one", "two", "three", "four"]) {
    businesses.push(await makeTenant(label, "full_automate"));
  }
  owner = await makeOwner(businesses[0]);

  for (const tenant of businesses.slice(1)) {
    const member = await service
      .from("tenant_members")
      .insert({ user_id: owner.id, tenant_id: tenant.id, role: "client_admin" });
    assert.equal(member.error, null, String(member.error));
  }
  for (const tenant of businesses) {
    const contact = await service
      .from("contacts")
      .insert({ tenant_id: tenant.id, name: `Keep ${tenant.slug}` });
    assert.equal(contact.error, null, String(contact.error));
  }
});

afterAll(async () => {
  await service
    .from("system_settings")
    .upsert(
      { key: "business_limit_crm_system", value: savedGrowthLimit ?? "3" },
      { onConflict: "key" },
    );
  if (owner?.id) {
    await service.from("business_slots").delete().eq("user_id", owner.id);
  }
  for (const tenantId of tenantIds) {
    await service.from("contacts").delete().eq("tenant_id", tenantId);
    await service.from("tenant_invites").delete().eq("tenant_id", tenantId);
    await service.from("audit_log").delete().eq("tenant_id", tenantId);
    await service.from("health_events").delete().eq("tenant_id", tenantId);
  }
  for (const tenantId of tenantIds) {
    await service.from("tenants").delete().eq("id", tenantId);
  }
  if (owner?.id) await service.auth.admin.deleteUser(owner.id).catch(() => undefined);
  await db.close();
});

test("downgrade preview states one plain confirmation line with the real counts", async () => {
  const preview = await previewTenantPlanChange(businesses[0].id, "crm_system");
  assert.equal(preview.ok, true, preview.ok ? "" : preview.error.message);
  if (!preview.ok) return;
  assert.equal(preview.data.downgrade, true);
  assert.equal(preview.data.businessCount, 4);
  assert.equal(preview.data.newLimit, 2);
  assert.equal(preview.data.readOnlyCount, 2);
  assert.equal(
    preview.data.confirmation,
    "This account goes to Growth. 2 of its 4 businesses will become read-only until slots are added.",
  );
});

test("downgrade locks only businesses over the new limit and deletes no data", async () => {
  const changed = await changeTenantPlan(businesses[0].id, "crm_system");
  assert.equal(changed.ok, true, changed.ok ? "" : changed.error.message);
  if (!changed.ok) return;
  assert.equal(changed.data.from, "full_automate");
  assert.equal(changed.data.downgraded, true);
  assert.equal(changed.data.businessCount, 4);
  assert.equal(changed.data.readOnlyCount, 2);

  const { data: rows } = await service
    .from("tenants")
    .select("id, plan, read_only_at, business_name")
    .in("id", tenantIds)
    .order("created_at", { ascending: true });
  assert.equal(rows.length, 4);
  assert.ok(rows.every((row) => row.plan === "crm_system"), "the whole account moves down together");
  const locked = rows.filter((row) => row.read_only_at !== null);
  const active = rows.filter((row) => row.read_only_at === null);
  assert.equal(locked.length, 2, "two of four businesses become read-only");
  assert.equal(active.length, 2);
  assert.ok(active.some((row) => row.id === businesses[0].id), "the current business stays active");

  // All old rows remain stored and readable (RLS reads only the active business).
  const { data: kept } = await service
    .from("contacts")
    .select("tenant_id")
    .in("tenant_id", tenantIds);
  assert.equal(kept.length, 4, "no contact row was deleted on downgrade");

  // An active business stays writable through the owner's own client.
  const activeWrite = await owner.client
    .from("contacts")
    .insert({ tenant_id: businesses[0].id, name: "Active write" });
  assert.equal(activeWrite.error, null, String(activeWrite.error));

  // Switch to a read-only business so the owner's client can read it.
  const lockedTenant = locked[0];
  await service
    .from("profiles")
    .update({ active_tenant_id: lockedTenant.id })
    .eq("id", owner.id);

  // A read-only business refuses insert, update and delete but still reads.
  const insert = await owner.client
    .from("contacts")
    .insert({ tenant_id: lockedTenant.id, name: "Blocked write" });
  assert.ok(insert.error, "insert in a read-only business is refused");
  assert.match(String(insert.error.message), /CRM_BUSINESS_READ_ONLY/);

  const { data: lockedContacts } = await owner.client
    .from("contacts")
    .select("id, name")
    .eq("tenant_id", lockedTenant.id);
  assert.equal(lockedContacts.length, 1, "read-only business data stays readable");
  const update = await owner.client
    .from("contacts")
    .update({ name: "Blocked update" })
    .eq("id", lockedContacts[0].id);
  assert.ok(update.error, "update in a read-only business is refused");
  const remove = await owner.client.from("contacts").delete().eq("id", lockedContacts[0].id);
  assert.ok(remove.error, "delete in a read-only business is refused");

  const { data: afterLocked } = await service
    .from("contacts")
    .select("name")
    .eq("tenant_id", lockedTenant.id);
  assert.equal(afterLocked.length, 1);
  const lockedSlug = businesses.find((row) => row.id === lockedTenant.id)?.slug;
  assert.equal(afterLocked[0].name, `Keep ${lockedSlug}`);
});

test("adding a slot unlocks one read-only business and ties the slot to it", async () => {
  const { data: before } = await service
    .from("tenants")
    .select("id, read_only_at")
    .in("id", tenantIds)
    .not("read_only_at", "is", null)
    .order("created_at", { ascending: true });
  assert.equal(before.length, 2);
  const unlockId = before[0].id;

  const slot = await service
    .from("business_slots")
    .insert({ user_id: owner.id, price_cents: 2500, monthly_cents: 1500 })
    .select("*")
    .single();
  assert.equal(slot.error, null, String(slot.error));

  const { data: unlocked } = await service
    .from("tenants")
    .select("id, read_only_at")
    .eq("id", unlockId)
    .single();
  assert.equal(unlocked.read_only_at, null, "the new slot makes one business active again");
  const { data: slotRow } = await service
    .from("business_slots")
    .select("used_by_tenant_id")
    .eq("id", slot.data.id)
    .single();
  assert.equal(slotRow.used_by_tenant_id, unlockId, "the slot is tied to the unlocked business");

  const write = await owner.client
    .from("contacts")
    .insert({ tenant_id: unlockId, name: "Slot business write" });
  assert.equal(write.error, null, String(write.error));
});

test("seats over the new limit stay in place for the owner to trim", async () => {
  const { error: inviteError } = await service.from("tenant_invites").insert([
    {
      tenant_id: businesses[0].id,
      email: `pending-one-${stamp}@example.com`,
      role: "client_user",
      invited_by: owner.id,
      token_hash: `downgrade-invite-one-${stamp}`,
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    },
    {
      tenant_id: businesses[0].id,
      email: `pending-two-${stamp}@example.com`,
      role: "client_user",
      invited_by: owner.id,
      token_hash: `downgrade-invite-two-${stamp}`,
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    },
  ]);
  assert.equal(inviteError, null, String(inviteError));

  const preview = await previewTenantPlanChange(businesses[0].id, "starter");
  assert.equal(preview.ok, true, preview.ok ? "" : JSON.stringify(preview.error));
  if (!preview.ok) return;
  assert.equal(preview.data.seatsOver, 2);
  assert.ok(preview.data.confirmation.includes("2 seats are over the new limit and will be trimmed by the owner."));

  const membersBefore = await service
    .from("tenant_members")
    .select("user_id")
    .eq("tenant_id", businesses[0].id);
  assert.equal(membersBefore.error, null, String(membersBefore.error));
  const changed = await changeTenantPlan(businesses[0].id, "starter");
  assert.equal(changed.ok, true, changed.ok ? "" : changed.error.message);
  const membersAfter = await service
    .from("tenant_members")
    .select("user_id")
    .eq("tenant_id", businesses[0].id);
  assert.equal(membersAfter.error, null, String(membersAfter.error));
  assert.equal(membersAfter.data.length, membersBefore.data.length, "downgrade never removes a member");
});
