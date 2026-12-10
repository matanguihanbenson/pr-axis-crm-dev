import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

/**
 * SEC-008. A client changes a ticket through one function. A direct table
 * update is refused, so the description, the assignee and the timestamps of a
 * filed ticket cannot be rewritten from the browser.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP ticket update gates: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const db = connectDatabase(databaseUrl);
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const password = `Ticket-${stamp}`;
const created = [];
let userId;
let ticketId;

async function signIn(email) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  assert.equal(error, null, String(error));
  return client;
}

beforeAll(async () => {
  const migration = readFileSync(
    "supabase/migrations/20261210000400_ticket_status_rpc.sql",
    "utf8",
  );
  await db.unsafe(migration);
  await db.unsafe(migration);

  const tenant = await service
    .from("tenants")
    .insert({
      slug: `ticket-update-${stamp}`,
      business_name: "Ticket update QA",
      status: "active",
      timezone: "UTC",
    })
    .select("id")
    .single();
  assert.equal(tenant.error, null, String(tenant.error));
  created.push(tenant.data.id);

  const email = `ticket-update-${stamp}@example.com`;
  const user = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  assert.equal(user.error, null, String(user.error));
  userId = user.data.user.id;

  await service.from("tenant_members").insert({
    tenant_id: tenant.data.id,
    user_id: userId,
    role: "client_admin",
  });
  await service
    .from("profiles")
    .update({ tenant_id: tenant.data.id, active_tenant_id: tenant.data.id })
    .eq("id", userId);

  const client = await signIn(email);
  const ticket = await client
    .from("support_tickets")
    .insert({
      tenant_id: tenant.data.id,
      created_by: userId,
      title: "Cannot export contacts",
      description: "The export button does nothing.",
      category: "Technical",
      priority: "Normal",
    })
    .select("id")
    .single();
  assert.equal(ticket.error, null, String(ticket.error));
  ticketId = ticket.data.id;
});

afterAll(async () => {
  if (ticketId) await service.from("support_tickets").delete().eq("id", ticketId);
  if (created.length > 0) {
    await service.from("support_ticket_messages").delete().in("tenant_id", created);
    await service.from("tenant_members").delete().in("tenant_id", created);
  }
  if (userId) await service.auth.admin.deleteUser(userId);
  for (const id of created) await service.from("tenants").delete().eq("id", id);
  await db.close();
});

test("a direct table update can no longer rewrite the description", async () => {
  const email = `ticket-update-${stamp}@example.com`;
  const client = await signIn(email);

  const { error } = await client
    .from("support_tickets")
    .update({ description: "Rewritten by the client." })
    .eq("id", ticketId);

  assert.notEqual(error, null, "the table update grant is revoked");

  const stored = await service
    .from("support_tickets")
    .select("description")
    .eq("id", ticketId)
    .single();
  assert.equal(stored.data.description, "The export button does nothing.");
});

test("the status function moves the status and its timestamp only", async () => {
  const email = `ticket-update-${stamp}@example.com`;
  const client = await signIn(email);

  const { data, error } = await client.rpc("set_client_ticket_status", {
    p_ticket_id: ticketId,
    p_status: "Closed",
  });
  assert.equal(error, null, String(error));
  assert.equal(data.status, "Closed");
  assert.ok(data.closed_at, "a close writes its own timestamp");
  assert.equal(data.description, "The export button does nothing.");

  const stored = await service.from("support_tickets").select("*").eq("id", ticketId).single();
  assert.equal(stored.data.status, "Closed");
  assert.equal(stored.data.resolved_at, null);
});

test("a status the client does not own is refused", async () => {
  const email = `ticket-update-${stamp}@example.com`;
  const client = await signIn(email);

  const { error } = await client.rpc("set_client_ticket_status", {
    p_ticket_id: ticketId,
    p_status: "In progress",
  });
  assert.notEqual(error, null, "In progress belongs to the admin");

  const stored = await service.from("support_tickets").select("status").eq("id", ticketId).single();
  assert.equal(stored.data.status, "Closed");
});
