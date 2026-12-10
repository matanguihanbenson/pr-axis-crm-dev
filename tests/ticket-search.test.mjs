import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

/**
 * SEC-006. Ticket search escapes PostgREST filter syntax before it enters
 * or(), so a value such as "1,x" reads as text instead of a new condition.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP ticket search gates: Supabase environment is not set.");
  process.exit(0);
}

mock.module("server-only", () => ({}));

const { listTenantTickets } = await import("@/lib/db/tickets");

const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const stamp = Date.now();
const created = [];

async function makeTenant() {
  const { data, error } = await service
    .from("tenants")
    .insert({
      slug: `ticket-search-${stamp}`,
      business_name: "Ticket search QA",
      status: "active",
      timezone: "UTC",
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  created.push(data.id);
  return data.id;
}

async function makeOwner(tenantId) {
  const { data, error } = await service.auth.admin.createUser({
    email: `ticket-search-${stamp}@example.com`,
    password: `Search-${stamp}`,
    email_confirm: true,
  });
  assert.equal(error, null, String(error));
  await service.from("tenant_members").insert({
    tenant_id: tenantId,
    user_id: data.user.id,
    role: "client_admin",
  });
  await service
    .from("profiles")
    .update({ tenant_id: tenantId, active_tenant_id: tenantId })
    .eq("id", data.user.id);
  return data.user.id;
}

async function makeTicket(tenantId, userId, title) {
  const { error } = await service.from("support_tickets").insert({
    tenant_id: tenantId,
    created_by: userId,
    title,
    description: `About ${title}`,
    category: "General",
    priority: "Normal",
  });
  assert.equal(error, null, String(error));
}

let tenantId;
let userId;

beforeAll(async () => {
  tenantId = await makeTenant();
  userId = await makeOwner(tenantId);
  await makeTicket(tenantId, userId, "Printer 1,x is broken");
  await makeTicket(tenantId, userId, "Alpha report");
  await makeTicket(tenantId, userId, "Beta report");
});

afterAll(async () => {
  if (created.length > 0) {
    await service.from("support_ticket_messages").delete().eq("tenant_id", created[0]);
  }
  await service.from("support_tickets").delete().eq("tenant_id", tenantId);
  await service.from("tenant_members").delete().eq("tenant_id", tenantId);
  if (userId) await service.auth.admin.deleteUser(userId);
  for (const id of created) await service.from("tenants").delete().eq("id", id);
});

test("a comma in the search is text, not a new filter condition", async () => {
  const result = await listTenantTickets(service, tenantId, { search: "1,x" });

  assert.equal(result.ok, true, result.ok ? "" : result.error.message);
  assert.equal(result.data.length, 1);
  assert.equal(result.data[0].title, "Printer 1,x is broken");
});

test("parentheses and percent signs stay text and do not break the list", async () => {
  const withParens = await listTenantTickets(service, tenantId, { search: "Printer (1" });
  assert.equal(withParens.ok, true, withParens.ok ? "" : withParens.error.message);
  assert.equal(withParens.data.length, 0);

  const withPercent = await listTenantTickets(service, tenantId, { search: "%" });
  assert.equal(withPercent.ok, true, withPercent.ok ? "" : withPercent.error.message);
  assert.equal(withPercent.data.length, 0, "a bare percent matches no title literally");
});

test("a plain search still finds its ticket", async () => {
  const result = await listTenantTickets(service, tenantId, { search: "Alpha" });
  assert.equal(result.ok, true);
  assert.equal(result.data.length, 1);
});
