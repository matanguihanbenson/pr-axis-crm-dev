import { afterAll, beforeAll, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

/**
 * T-045, the rules the leads migration carries (D-346).
 *
 * A lead with no due date is stored and stays out of the due count. A Later
 * lead with no revisit date is refused. Reopen sets today. A won contact leaves
 * the board. A client of one tenant cannot read or change another tenant's row.
 * The source cannot change after intake.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP leads migration test: Supabase environment is not set.");
} else {
  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const password = `Leads-${stamp}`;
  const today = new Date().toISOString().slice(0, 10);
  const tenants = [];
  const users = [];
  let clientA;
  let clientB;
  let tenantA;
  let tenantB;
  let stageA;

  async function createTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Leads QA ${label}`,
        slug: `leads-qa-${stamp}-${label}`,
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

  async function createOwner(tenantId, label) {
    const email = `leads-${stamp}-${label}@example.com`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    const userId = created.data.user.id;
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

  async function firstStage(tenantId) {
    const { data, error } = await service
      .from("pipeline_stages")
      .select("id, pipeline_id")
      .eq("tenant_id", tenantId)
      .order("position")
      .limit(1)
      .single();
    assert.equal(error, null, String(error));
    return data;
  }

  let sequence = 0;

  async function createLead(tenantId, label) {
    sequence += 1;
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name: `Lead ${label} ${sequence}`,
        phone: `+1555${String(stamp).slice(-6)}${String(sequence).padStart(2, "0")}`,
        email: `lead-${stamp}-${sequence}@example.com`,
        source: "manual",
      })
      .select("id, name, tenant_id, phone, email")
      .single();
    assert.equal(error, null, String(error));
    return data;
  }

  async function createCard(contact, stage, nextAction, due) {
    const { data, error } = await service
      .from("opportunities")
      .insert({
        tenant_id: contact.tenant_id,
        pipeline_id: stage.pipeline_id,
        stage_id: stage.id,
        contact_id: contact.id,
        title: contact.name,
        next_action: nextAction,
        action_due: due,
      })
      .select("id, action_due, next_action")
      .single();
    assert.equal(error, null, String(error));
    return data;
  }

  beforeAll(async () => {
    tenantA = await createTenant("a");
    tenantB = await createTenant("b");
    clientA = await createOwner(tenantA, "a");
    clientB = await createOwner(tenantB, "b");
    stageA = await firstStage(tenantA);
  });

  afterAll(async () => {
    if (clientA) await clientA.auth.signOut();
    if (clientB) await clientB.auth.signOut();
    for (const tenantId of tenants) {
      await service.from("audit_log").delete().eq("tenant_id", tenantId);
    }
    for (const userId of users) {
      await service.auth.admin.deleteUser(userId);
    }
    for (const tenantId of tenants) {
      await service.from("tenants").delete().eq("id", tenantId);
    }
  });

  test("a lead with no due date saves and stays out of the due count", async () => {
    const contact = await createLead(tenantA, "no date");
    const saved = await clientA.from("opportunities").insert({
      tenant_id: tenantA,
      pipeline_id: stageA.pipeline_id,
      stage_id: stageA.id,
      contact_id: contact.id,
      title: contact.name,
      next_action: "Review this lead",
    });
    assert.equal(saved.error, null, String(saved.error));

    const due = await clientA
      .from("opportunities")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantA)
      .lte("action_due", today);
    assert.equal(due.error, null, String(due.error));
    assert.equal(due.count, 0, "a card with no due date is not counted");

    const noStep = await clientA.from("opportunities").insert({
      tenant_id: tenantA,
      pipeline_id: stageA.pipeline_id,
      stage_id: stageA.id,
      contact_id: contact.id,
      title: contact.name,
    });
    assert.notEqual(noStep.error, null, "a card with no next step is refused");
    assert.equal(noStep.error?.code, "23502", "the refusal comes from the not null rule");
  });

  test("a Later lead with no date is refused, and so is a past date", async () => {
    const contact = await createLead(tenantA, "later");

    const noDate = await clientA.rpc("close_lead", {
      p_contact_id: contact.id,
      p_state: "later",
      p_reason: null,
      p_later_until: null,
    });
    assert.notEqual(noDate.error, null);
    assert.match(noDate.error?.message ?? "", /revisit date/);

    const past = await clientA.rpc("close_lead", {
      p_contact_id: contact.id,
      p_state: "later",
      p_reason: null,
      p_later_until: "2020-01-01",
    });
    assert.notEqual(past.error, null);
    assert.match(past.error?.message ?? "", /today or later/);

    const still = await service
      .from("contacts")
      .select("lifecycle")
      .eq("id", contact.id)
      .single();
    assert.equal(still.data?.lifecycle, "lead");
  });

  test("a won contact leaves the board", async () => {
    const contact = await createLead(tenantA, "won");
    await createCard(contact, stageA, "Review this lead", null);

    const won = await clientA.rpc("win_lead", {
      p_contact_id: contact.id,
      p_company_id: null,
      p_company_name: `Won Company ${stamp}`,
      p_company_phone: null,
      p_company_email: null,
    });
    assert.equal(won.error, null, String(won.error));
    assert.ok(won.data, "the company id is returned");

    const person = await service
      .from("contacts")
      .select("lifecycle, won_at, company_id, source")
      .eq("id", contact.id)
      .single();
    assert.equal(person.data?.lifecycle, "won");
    assert.ok(person.data?.won_at, "the won date is set");
    assert.equal(person.data?.source, "manual", "the source is unchanged");
    assert.equal(person.data?.company_id, won.data);

    const cards = await service
      .from("opportunities")
      .select("id")
      .eq("contact_id", contact.id);
    assert.equal(cards.data?.length, 0, "the card is gone");

    const audit = await service
      .from("audit_log")
      .select("id")
      .eq("tenant_id", tenantA)
      .eq("target_id", contact.id)
      .eq("action", "lead.won");
    assert.equal(audit.data?.length, 1, "one audit row is written");
  });

  test("reopen sets today as the due date", async () => {
    const contact = await createLead(tenantA, "reopen");
    await createCard(contact, stageA, "Review this lead", null);
    const won = await clientA.rpc("win_lead", {
      p_contact_id: contact.id,
      p_company_id: null,
      p_company_name: null,
      p_company_phone: null,
      p_company_email: null,
    });
    assert.equal(won.error, null, String(won.error));

    const cardId = await clientA.rpc("reopen_lead", { p_contact_id: contact.id });
    assert.equal(cardId.error, null, String(cardId.error));

    const card = await service
      .from("opportunities")
      .select("id, next_action, action_due")
      .eq("id", cardId.data)
      .single();
    assert.equal(card.data?.next_action, "Pick this lead up again");
    assert.equal(card.data?.action_due, today);
  });

  test("a lost lead needs a reason", async () => {
    const contact = await createLead(tenantA, "lost");

    const refused = await clientA.rpc("close_lead", {
      p_contact_id: contact.id,
      p_state: "lost",
      p_reason: null,
      p_later_until: null,
    });
    assert.notEqual(refused.error, null);
    assert.match(refused.error?.message ?? "", /reason/);

    const closed = await clientA.rpc("close_lead", {
      p_contact_id: contact.id,
      p_state: "lost",
      p_reason: "Price",
      p_later_until: null,
    });
    assert.equal(closed.error, null, String(closed.error));

    const person = await service
      .from("contacts")
      .select("lifecycle, lost_reason, lost_at")
      .eq("id", contact.id)
      .single();
    assert.equal(person.data?.lifecycle, "lost");
    assert.equal(person.data?.lost_reason, "Price");
    assert.ok(person.data?.lost_at);
  });

  test("the source cannot change after intake", async () => {
    const contact = await createLead(tenantA, "source");
    const changed = await clientA
      .from("contacts")
      .update({ source: "booking" })
      .eq("id", contact.id)
      .select("id");
    assert.notEqual(changed.error, null);
    assert.match(changed.error?.message ?? "", /source cannot change/);
  });

  test("a client cannot read or change another tenant's row", async () => {
    const contact = await createLead(tenantB, "other");

    const read = await clientA.from("contacts").select("id").eq("id", contact.id);
    assert.equal(read.data?.length, 0, "no cross-tenant read");

    const update = await clientA
      .from("contacts")
      .update({ name: "Changed by the wrong tenant" })
      .eq("id", contact.id)
      .select("id");
    assert.equal(update.data?.length, 0, "no cross-tenant write");

    const rpc = await clientA.rpc("close_lead", {
      p_contact_id: contact.id,
      p_state: "lost",
      p_reason: "Price",
      p_later_until: null,
    });
    assert.notEqual(rpc.error, null);
    assert.match(rpc.error?.message ?? "", /CRM_UNAUTHORIZED/);

    const sources = await clientA
      .from("lead_sources")
      .select("id")
      .eq("tenant_id", tenantB);
    assert.equal(sources.data?.length, 0, "no cross-tenant source read");
  });

  test("the duplicate check returns the same person", async () => {
    const contact = await createLead(tenantA, "duplicate");
    const byPhone = await clientA.rpc("lead_duplicate_match", {
      p_tenant: tenantA,
      p_phone: contact.phone,
      p_email: null,
    });
    assert.equal(byPhone.error, null, String(byPhone.error));
    assert.equal(byPhone.data?.[0]?.id, contact.id);

    const noMatch = await clientA.rpc("lead_duplicate_match", {
      p_tenant: tenantA,
      p_phone: "+19990000000",
      p_email: "nobody@example.com",
    });
    assert.equal(noMatch.data?.length, 0);
  });
}
