import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { connectDatabase, databaseUrlFromEnv } from "./support/database.mjs";

mock.module("server-only", () => ({}));

/**
 * The first code review fixes for the leads work.
 *
 * CR-01 the pipeline reads and the card move no longer touch the dropped
 * archived column. HI-01 the admin import writes through the one writer.
 * HI-03 a passed Later lead comes back. HI-04 the leads route is a feature.
 * ME-01 to ME-09 the medium findings.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = databaseUrlFromEnv();

if (!url || !anonKey || !serviceKey || !databaseUrl) {
  console.log("SKIP leads fixes: Supabase environment is not set.");
  process.exit(0);
}

const { createLead } = await import("@/lib/db/contacts");
const {
  countLeadsNeedingAttention,
  listLeadSources,
  listLeads,
  pickUpLaterLeads,
} = await import("@/lib/db/leads");
const { createOpportunity, listOpportunityCards } = await import("@/lib/db/opportunities");
const { followUpQueue } = await import("@/lib/db/follow-up");
const { listStages, moveContactToStage } = await import("@/lib/db/pipeline");
const { importTenantContactRows } = await import("@/lib/db/admin-contacts");
const { leadWonLine } = await import("@/lib/leads");
const { routeIsDisabled, getModule } = await import("@/lib/modules");

const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = connectDatabase(databaseUrl);

const stamp = Date.now();
const password = `Fixes-${stamp}`;
const tenants = [];
const users = [];
let client;
let tenant;
let userId;
let stages;
let pipeline;

async function createTenant(label) {
  const { data, error } = await service
    .from("tenants")
    .insert({
      business_name: `Leads Fixes ${label} ${stamp}`,
      slug: `leads-fixes-${label}-${stamp}`,
      status: "active",
      plan: "crm_system",
      provider: "plivo",
      a2p_status: "not_required",
      timezone: "UTC",
    })
    .select("id, slug")
    .single();
  assert.equal(error, null, String(error));
  tenants.push(data.id);
  return data;
}

async function createOwner(tenantId) {
  const email = `leads-fixes-${stamp}@example.com`;
  const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
  assert.equal(created.error, null, String(created.error));
  userId = created.data.user.id;
  users.push(userId);

  const member = await service
    .from("tenant_members")
    .insert({ tenant_id: tenantId, user_id: userId, role: "client_admin" });
  assert.equal(member.error, null, String(member.error));

  const profile = await service
    .from("profiles")
    .update({ tenant_id: tenantId, active_tenant_id: tenantId })
    .eq("id", userId);
  assert.equal(profile.error, null, String(profile.error));

  const signed = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signIn = await signed.auth.signInWithPassword({ email, password });
  assert.equal(signIn.error, null, String(signIn.error));
  return signed;
}

let sequence = 0;
function person(label) {
  sequence += 1;
  return {
    name: `Fix Lead ${label} ${sequence}`,
    phone: `+1555${String(stamp).slice(-6)}${String(sequence).padStart(2, "0")}`,
    email: `fix-${stamp}-${sequence}@example.com`,
    source: "manual",
  };
}

async function makeLead(label) {
  const created = await createLead(client, tenant, person(label));
  if (!created.ok || !created.data.created) {
    throw new Error(created.ok ? "duplicate" : created.error.message);
  }
  return created.data.contact;
}

async function addLater(laterUntil, label) {
  const values = person(label);
  const { data, error } = await service
    .from("contacts")
    .insert({
      tenant_id: tenant,
      name: values.name,
      phone: values.phone,
      email: values.email,
      source: "manual",
      lifecycle: "later",
      later_until: laterUntil,
    })
    .select("id")
    .single();
  assert.equal(error, null, String(error));
  return data.id;
}

beforeAll(async () => {
  const created = await createTenant("a");
  tenant = created.id;
  client = await createOwner(tenant);
  const stageRows = await listStages(service, tenant);
  assert.equal(stageRows.ok, true, String(stageRows.error));
  stages = stageRows.data;
  pipeline = stages[0].pipeline_id;
});

afterAll(async () => {
  if (client) await client.auth.signOut();
  for (const tenantId of tenants) {
    await db`delete from public.audit_log where tenant_id = ${tenantId}`;
  }
  for (const userId_ of users) await service.auth.admin.deleteUser(userId_);
  for (const tenantId of tenants) await service.from("tenants").delete().eq("id", tenantId);
  await db.close();
});

test("CR-01 the pipeline list and the card move read no archived column", async () => {
  const lead = await makeLead("pipeline");
  const cards = await listOpportunityCards(service, pipeline);
  assert.equal(cards.ok, true, String(cards.error));
  assert.ok(cards.data.some((card) => card.contact_id === lead.id));

  const target = stages[1];
  const moved = await moveContactToStage(service, tenant, lead.id, target.name);
  assert.equal(moved.ok, true, String(moved.error));

  const after = await service
    .from("opportunities")
    .select("stage_id")
    .eq("contact_id", lead.id)
    .eq("stage_id", target.id);
  assert.equal(after.error, null, String(after.error));
  assert.ok(after.data.length > 0, "the card is in the target stage");

  const queue = await followUpQueue(service, tenant, 0);
  assert.equal(queue.ok, true, String(queue.error));
});

test("a new opportunity has the same initial next step as lead intake", async () => {
  const contact = await makeLead("opportunity-next-step");
  const result = await createOpportunity(client, tenant, {
    pipelineId: pipeline,
    stageId: stages[0].id,
    contactId: contact.id,
    title: "Second opportunity",
  }, null);
  assert.equal(result.ok, true, String(result.error));
  assert.equal(result.data.next_action, "Review this lead");
});

test("the board reader ignores a Later lead even when a card still exists", async () => {
  const lead = await makeLead("board-open");
  const laterId = await addLater("2099-01-02", "board-later");
  const insert = await service.from("opportunities").insert({
    tenant_id: tenant, contact_id: laterId, pipeline_id: pipeline,
    stage_id: stages[0].id, title: "Deferred QA card", next_action: "Check in",
  });
  assert.equal(insert.error, null, insert.error?.message);

  const board = await listOpportunityCards(client, pipeline, { openLeadsOnly: true });
  assert.equal(board.ok, true, String(board.error));
  assert.ok(board.data.some(card => card.contact_id === lead.id));
  assert.ok(board.data.every(card => card.contact_id !== laterId));
});

test("HI-01 the admin import writes through the one lead writer", async () => {
  const report = await importTenantContactRows(
    tenant,
    ["Name", "Phone", "Email"],
    [["Imported Person", `+1555${String(stamp).slice(-6)}44`, `import-${stamp}@example.com`]],
    { Name: "name", Phone: "phone", Email: "email" },
  );
  assert.equal(report.ok, true, String(report.error));
  assert.equal(report.data.ready, 1);

  const { data: contact, error } = await service
    .from("contacts")
    .select("id, lifecycle, source")
    .eq("tenant_id", tenant)
    .eq("phone", `+1555${String(stamp).slice(-6)}44`)
    .single();
  assert.equal(error, null, String(error));
  assert.equal(contact.lifecycle, "lead");
  assert.equal(contact.source, "import");

  const { data: card, error: cardError } = await service
    .from("opportunities")
    .select("next_action")
    .eq("contact_id", contact.id)
    .single();
  assert.equal(cardError, null, String(cardError));
  assert.equal(card.next_action, "Review this lead");
});

test("HI-03 a Later lead whose date passed comes back to Open", async () => {
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const laterId = await addLater(yesterday, "pickup");

  await pickUpLaterLeads(client, tenant);

  const { data: contact, error } = await service
    .from("contacts")
    .select("lifecycle, later_until")
    .eq("id", laterId)
    .single();
  assert.equal(error, null, String(error));
  assert.equal(contact.lifecycle, "lead");
  assert.equal(contact.later_until, null);

  const cards = await service.from("opportunities").select("id").eq("contact_id", laterId);
  assert.equal(cards.error, null, String(cards.error));
  assert.equal(cards.data.length, 1, "the pickup writes one card");

  for (const page of ["app/(client)/leads/page.tsx", "app/(client)/pipeline/page.tsx"]) {
    assert.ok(readFileSync(page, "utf8").includes("pickUpLaterLeads"), `${page} runs the pickup`);
  }
});

test("HI-04 the leads route is a feature and a disabled module hides it", () => {
  assert.equal(
    getModule("core_crm").routes.find((route) => route.href === "/leads")?.featureId,
    "leads",
  );
  assert.equal(routeIsDisabled("/leads", ["core_crm"], ["core_crm:dashboard", "core_crm:contacts"]), true);
  assert.equal(routeIsDisabled("/leads", ["core_crm"], ["core_crm:leads"]), false);
});

test("ME-01 a lost reason must be one of the six", async () => {
  const lead = await makeLead("reason");
  const refused = await client.rpc("close_lead", {
    p_contact_id: lead.id,
    p_state: "lost",
    p_reason: "Pricee",
    p_later_until: null,
  });
  assert.notEqual(refused.error, null);
  assert.match(refused.error?.message ?? "", /six/);

  const accepted = await client.rpc("close_lead", {
    p_contact_id: lead.id,
    p_state: "lost",
    p_reason: "Price",
    p_later_until: null,
  });
  assert.equal(accepted.error, null, String(accepted.error));
});

test("ME-02 the win and lost audit rows name the actor", async () => {
  const winLead = await makeLead("audit-win");
  const won = await client.rpc("win_lead", {
    p_contact_id: winLead.id,
    p_company_id: null,
    p_company_name: null,
    p_company_phone: null,
    p_company_email: null,
  });
  assert.equal(won.error, null, String(won.error));

  const lostLead = await makeLead("audit-lost");
  const lost = await client.rpc("close_lead", {
    p_contact_id: lostLead.id,
    p_state: "lost",
    p_reason: "No answer",
    p_later_until: null,
  });
  assert.equal(lost.error, null, String(lost.error));

  for (const action of ["lead.won", "lead.lost"]) {
    const rows = await db`
      select actor_id, actor_role from public.audit_log
      where tenant_id = ${tenant} and action = ${action}
      order by created_at desc limit 1
    `;
    assert.equal(rows.length, 1, `${action} wrote one row`);
    assert.equal(rows[0].actor_id, userId, `${action} names the caller`);
    assert.equal(rows[0].actor_role, "client_admin");
  }
});

test("ME-03 a tenant with no pipeline stage gets the pipeline error, not a config error", async () => {
  const bare = await createTenant("bare");
  const removed = await db`delete from public.pipeline_stages where tenant_id = ${bare.id}`;
  assert.ok(removed.count >= 0);

  const attempted = await createLead(service, bare.id, person("no-pipeline"));
  assert.equal(attempted.ok, false);
  assert.equal(attempted.ok ? "" : attempted.error.code, "CRM_PIPELINE_SAVE_FAILED");
});

test("ME-04 the attention count holds leads only", async () => {
  const today = new Date().toISOString().slice(0, 10);
  const before = await countLeadsNeedingAttention(service, tenant, today);
  assert.equal(before.ok, true, String(before.error));

  const won = await makeLead("attention-won");
  const result = await client.rpc("win_lead", {
    p_contact_id: won.id,
    p_company_id: null,
    p_company_name: null,
    p_company_phone: null,
    p_company_email: null,
  });
  assert.equal(result.error, null, String(result.error));
  const { error } = await service.from("opportunities").insert({
    tenant_id: tenant,
    pipeline_id: pipeline,
    stage_id: stages[0].id,
    contact_id: won.id,
    title: "A card a won person must not add",
    next_action: "Call",
    action_due: today,
  });
  assert.equal(error, null, String(error));

  const after = await countLeadsNeedingAttention(service, tenant, today);
  assert.equal(after.ok, true, String(after.error));
  assert.equal(after.data, before.data, "a won person's card adds nothing");
});

test("ME-05 the Later tab reads by the revisit date", async () => {
  const soon = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const sooner = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const lateId = await addLater(soon, "later-two");
  const earlyId = await addLater(sooner, "later-one");

  const rows = await listLeads(service, tenant, {
    tab: "later",
    today: new Date().toISOString().slice(0, 10),
    limit: 50,
    offset: 0,
  });
  assert.equal(rows.ok, true, String(rows.error));
  const ids = rows.data.rows.map((row) => row.id);
  assert.ok(ids.indexOf(earlyId) < ids.indexOf(lateId), "the nearer date comes first");
});

test("ME-06 the name sort runs in the query", async () => {
  const rows = await listLeads(service, tenant, {
    tab: "all",
    today: new Date().toISOString().slice(0, 10),
    limit: 50,
    offset: 0,
    sort: "name",
    dir: "asc",
  });
  assert.equal(rows.ok, true, String(rows.error));
  const names = rows.data.rows.map((row) => row.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));
});

test("ME-07 a closed lead has no card column to show", async () => {
  const lead = await makeLead("closed-row");
  const result = await client.rpc("win_lead", {
    p_contact_id: lead.id,
    p_company_id: null,
    p_company_name: null,
    p_company_phone: null,
    p_company_email: null,
  });
  assert.equal(result.error, null, String(result.error));

  const rows = await listLeads(service, tenant, {
    tab: "won",
    today: new Date().toISOString().slice(0, 10),
    limit: 50,
    offset: 0,
  });
  assert.equal(rows.ok, true, String(rows.error));
  const row = rows.data.rows.find((entry) => entry.id === lead.id);
  assert.ok(row);
  assert.equal(row.lifecycle, "won");
  assert.equal(row.stage_name, null);
  assert.equal(row.next_action, null);
});

test("ME-08 the won sentence follows the spec", () => {
  assert.match(leadWonLine("2026-12-10T09:00:00Z"), /^Won on .+\. Added to Contacts on .+\.$/);
});

test("ME-09 and HI-02 the lead page has no dead branch and uses the shared failure parts", () => {
  const text = readFileSync("app/(client)/leads/[id]/page.tsx", "utf8");
  assert.equal(text.includes("!sources.ok || !members.ok"), false);
  assert.ok(text.includes("<PageError"));
  assert.ok(text.includes("<PanelError"));
  assert.equal(text.includes("return <ErrorBox error={session.error} />"), false);
});

test("LO-07 a win reuses a company matched by phone or email", async () => {
  const one = await makeLead("company-one");
  const two = await makeLead("company-two");
  const phone = `+1555${String(stamp).slice(-6)}88`;

  for (const lead of [one, two]) {
    const won = await client.rpc("win_lead", {
      p_contact_id: lead.id,
      p_company_id: null,
      p_company_name: `Review Company ${stamp}`,
      p_company_phone: phone,
      p_company_email: null,
    });
    assert.equal(won.error, null, String(won.error));
  }

  const { data, error } = await service
    .from("companies")
    .select("id")
    .eq("tenant_id", tenant)
    .eq("phone", phone);
  assert.equal(error, null, String(error));
  assert.equal(data.length, 1, "the second win reuses the company");
});

test("LO-07 a new lead source appears in the filter with no code change", async () => {
  const key = `referral-${stamp}`;
  const inserted = await service
    .from("lead_sources")
    .insert({ tenant_id: tenant, key, label: "Referral", position: 50 });
  assert.equal(inserted.error, null, String(inserted.error));

  const sources = await listLeadSources(service, tenant);
  assert.equal(sources.ok, true, String(sources.error));
  assert.ok(sources.data.some((row) => row.key === key));
});
