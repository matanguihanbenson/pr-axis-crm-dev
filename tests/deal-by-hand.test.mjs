import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * A person makes a deal by hand: a person, a stage and a value. The row proves
 * the save, and the dialog proves why a save that cannot work says so.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP deal by hand test: Supabase environment is not set.");
} else {
  const { createLead } = await import("@/lib/db/contacts");
  const { createOpportunity } = await import("@/lib/db/opportunities");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const tenants = [];
  const users = [];
  let client;
  let tenantId;
  let userId;
  let email;

  async function tenant() {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Hand deal QA ${stamp}`,
        slug: `hand-deal-qa-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data.id;
  }

  async function owner(id) {
    email = `hand-deal-${stamp}@example.com`;
    const password = `Deal-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    userId = created.data.user.id;
    users.push(userId);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: id, user_id: created.data.user.id, role: "client_admin" });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({ tenant_id: id, active_tenant_id: id })
      .eq("id", created.data.user.id);
    assert.equal(profile.error, null, String(profile.error));
    const signed = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await signed.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, String(signIn.error));
    return signed;
  }

  beforeAll(async () => {
    tenantId = await tenant();
    client = await owner(tenantId);
  });

  afterAll(async () => {
    if (client) await client.auth.signOut();
    for (const id of tenants) await service.from("audit_log").delete().eq("tenant_id", id);
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("the create-deal action saves a person, a stage and a value", async () => {
    const person = await createLead(client, tenantId, {
      name: "Deal Person One",
      phone: `+1668${String(stamp).slice(-6)}01`,
      email: `deal-${stamp}@example.com`,
      source: "manual",
    });
    assert.equal(person.ok, true, String(person.error));
    if (!person.ok || !person.data.created) throw new Error("person not created");

    const { data: pipeline, error: pipelineError } = await client
      .from("pipelines")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("is_default", true)
      .single();
    assert.equal(pipelineError, null, String(pipelineError));
    const { data: stage, error: stageError } = await client
      .from("pipeline_stages")
      .select("id")
      .eq("pipeline_id", pipeline.id)
      .order("position")
      .limit(1)
      .single();
    assert.equal(stageError, null, String(stageError));

    const realSession = await import("@/lib/auth/session");
    mock.module("@/lib/supabase/server", () => ({ getServerSupabase: async () => client }));
    mock.module("@/lib/auth/session", () => ({
      ...realSession,
      getClientSession: async () => ({
        ok: true,
        data: {
          userId,
          email,
          role: "client_admin",
          tenant: { id: tenantId, timezone: "UTC" },
        },
      }),
    }));
    mock.module("next/cache", () => ({ revalidatePath: () => {} }));

    const { createOpportunityAction } = await import("@/app/(client)/pipeline/actions");
    const made = await createOpportunityAction({
      pipelineId: pipeline.id,
      stageId: stage.id,
      contactId: person.data.contact.id,
      title: "Typed Deal One",
      tags: [],
      expectedCloseDate: null,
      notes: null,
      value: { amount: 1200, currency: "PHP", rate: null },
    });
    assert.equal(made.error, null, JSON.stringify(made));

    const noPerson = await createOpportunityAction({
      pipelineId: pipeline.id,
      stageId: stage.id,
      title: "A deal with nobody",
      tags: [],
      expectedCloseDate: null,
      notes: null,
      value: { amount: 100, currency: "PHP", rate: null },
    });
    assert.ok(noPerson.error, "a deal without a person is refused");

    const { data: card, error } = await service
      .from("opportunities")
      .select("title, contact_id, stage_id, value_original_amount")
      .eq("tenant_id", tenantId)
      .eq("contact_id", person.data.contact.id)
      .eq("title", "Typed Deal One")
      .single();
    assert.equal(error, null, String(error));
    assert.equal(card.title, "Typed Deal One");
    assert.equal(card.contact_id, person.data.contact.id);
    assert.equal(card.stage_id, stage.id);
    assert.equal(card.value_original_amount, 1200);
  });

  test("a save with no person says why instead of only greying the button", () => {
    const dialog = readFileSync("components/client/OpportunityDialog.tsx", "utf8");
    assert.match(dialog, /Choose a person for this deal\./);
    assert.match(dialog, /if \(missing \|\| !contactChoice\)/);
    assert.doesNotMatch(dialog, /disabled=\{pending \|\| !title\.trim\(\)/);
  });

  test("the picker takes the row that was picked and closes", () => {
    const picker = readFileSync("components/shared/SearchablePicker.tsx", "utf8");
    assert.match(picker, /onSelect\(row\);\s*\n\s*changeOpen\(false\);/);
  });
}
