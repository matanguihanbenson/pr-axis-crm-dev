import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SQL } from "bun";
import { createClient } from "@supabase/supabase-js";

/**
 * Regression: a client ticket creation must write its ticket.created audit row
 * and must not create a CRM_AUDIT_WRITE_FAILED health event. The action writes
 * the ticket before the audit, so a failed audit is otherwise easy to miss.
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY,
 * SUPABASE_SERVICE_ROLE_KEY and DATABASE_URL in .env.local. It creates and
 * removes its own tenant and user.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

/** Env-file parsers stop at an unquoted # in a URL, so read this one raw. */
function databaseUrlFromEnv() {
  const loaded = process.env.DATABASE_URL;
  if (loaded && loaded.includes("@")) return loaded;
  try {
    const line = readFileSync(".env.local", "utf8")
      .split(/\r?\n/)
      .find((entry) => entry.startsWith("DATABASE_URL="));
    const value = line?.slice("DATABASE_URL=".length).trim();
    return value?.replace(/^(['"])(.*)\1$/, "$2");
  } catch {
    return undefined;
  }
}

const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP support audit regression: Supabase environment is not set.");
  process.exit(0);
}

process.env.NODE_ENV = "test";
mock.module("server-only", () => ({}));
mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const slug = `support-audit-${Date.now()}`;
const stamp = Date.now();
const clientEmail = `${slug}@example.com`;
const service = createClient(url, serviceKey, { auth: { persistSession: false } });
const auth = createClient(url, anonKey, { auth: { persistSession: false } });

const authParts = databaseUrl.match(/^(postgres(?:ql)?):\/\/(.*)@([^@]+)$/);
if (!authParts) throw new Error("DATABASE_URL must be postgres://user:password@host");
const credentials = authParts[2];
const separator = credentials.indexOf(":");
const db = new SQL(
  `${authParts[1]}://${encodeURIComponent(credentials.slice(0, separator))}:${encodeURIComponent(
    credentials.slice(separator + 1),
  )}@${authParts[3]}`,
);

let tenantId;
let clientId;
let clientUser;

mock.module("@/lib/auth/session", () => ({
  getClientSession: async () => ({
    ok: true,
    data: {
      userId: clientId,
      role: "client_admin",
      tenant: { id: tenantId, status: "active" },
      profile: { role: "client_admin", tenant_id: tenantId },
    },
  }),
}));
mock.module("@/lib/supabase/server", () => ({ getServerSupabase: async () => clientUser }));

const { createTicketAction } = await import("@/app/(client)/support/actions");

beforeAll(async () => {
  const tenant = await service
    .from("tenants")
    .insert({ slug, business_name: "Support audit regression" })
    .select("id")
    .single();
  assert.equal(tenant.error, null, String(tenant.error));
  tenantId = tenant.data.id;

  const user = await service.auth.admin.createUser({
    email: clientEmail,
    password: `Pw-${stamp}`,
    email_confirm: true,
  });
  assert.equal(user.error, null, String(user.error));
  clientId = user.data.user.id;

  await service.from("tenant_members").insert({
    user_id: clientId,
    tenant_id: tenantId,
    role: "client_admin",
  });
  await service
    .from("profiles")
    .update({ tenant_id: tenantId, active_tenant_id: tenantId, role: "client_admin" })
    .eq("id", clientId);

  const signIn = await auth.auth.signInWithPassword({
    email: clientEmail,
    password: `Pw-${stamp}`,
  });
  assert.equal(signIn.error, null, String(signIn.error));
  clientUser = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${signIn.data.session.access_token}` } },
  });
});

afterAll(async () => {
  if (tenantId) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
    await db`delete from public.health_events where tenant_id = ${tenantId}`;
    await db`delete from public.tenants where id = ${tenantId}`;
  }
  if (clientId) await db`delete from auth.users where id = ${clientId}`;
  await db.close();
});

test("client ticket creation writes its audit row and no audit-health event", async () => {
  const form = new FormData();
  form.set("title", "Audit regression");
  form.set("description", "A client ticket must keep its audit row.");
  form.set("category", "Technical");
  form.set("priority", "Normal");

  const result = await createTicketAction(form);
  assert.equal(result.error, null, String(result.error));
  assert.ok(result.ticketId);

  const audit = await db`
    select action, actor_id, actor_role, tenant_id, target_id
    from public.audit_log
    where tenant_id = ${tenantId} and action = 'ticket.created'
  `;
  assert.equal(audit.length, 1);
  assert.equal(audit[0].actor_id, clientId);
  assert.equal(audit[0].actor_role, "client_admin");
  assert.equal(audit[0].target_id, result.ticketId);

  const ticket = await db`
    select created_by from public.support_tickets
    where id = ${result.ticketId} and tenant_id = ${tenantId}
  `;
  assert.equal(ticket.length, 1);
  assert.equal(ticket[0].created_by, clientId);

  const health = await db`
    select count(*)::int as count from public.health_events
    where tenant_id = ${tenantId} and code = 'CRM_AUDIT_WRITE_FAILED'
  `;
  assert.equal(health[0].count, 0);
});
