import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * T-046, the one lead writer (D-346).
 *
 * The duplicate check runs on phone and email before a new person row, a new
 * person is written with one card and no due date, the source cannot change
 * after intake, a Later lead with no date is refused, and two intakes at the
 * same moment make one row.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP lead writer test: Supabase environment is not set.");
} else {
  const { createLead } = await import("@/lib/db/contacts");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const password = `Writer-${stamp}`;
  const tenants = [];
  const users = [];
  let clientA;
  let tenantA;
  let sequence = 0;

  async function createTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Writer QA ${label}`,
        slug: `writer-qa-${stamp}-${label}`,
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

  async function createOwner(tenantId) {
    const email = `writer-${stamp}@example.com`;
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

  function person(label) {
    sequence += 1;
    return {
      name: `Writer Lead ${label} ${sequence}`,
      phone: `+1555${String(stamp).slice(-6)}${String(sequence).padStart(2, "0")}`,
      email: `writer-${stamp}-${sequence}@example.com`,
    };
  }

  async function countPeople(phone) {
    const { data, error } = await service
      .from("contacts")
      .select("id")
      .eq("tenant_id", tenantA)
      .eq("phone", phone);
    assert.equal(error, null, String(error));
    return data?.length ?? 0;
  }

  async function countByEmail(email) {
    const { data, error } = await service
      .from("contacts")
      .select("id")
      .eq("tenant_id", tenantA)
      .eq("email", email);
    assert.equal(error, null, String(error));
    return data?.length ?? 0;
  }

  beforeAll(async () => {
    tenantA = await createTenant("a");
    clientA = await createOwner(tenantA);
  });

  afterAll(async () => {
    if (clientA) await clientA.auth.signOut();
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

  test("a duplicate phone is caught", async () => {
    const first = person("phone");
    const created = await createLead(clientA, tenantA, { ...first, source: "manual" });
    assert.equal(created.ok, true, String(created.error));
    assert.equal(created.ok && created.data.created, true);

    const second = await createLead(clientA, tenantA, {
      name: "Someone Else",
      phone: first.phone,
      email: `other-${stamp}@example.com`,
      source: "manual",
    });
    assert.equal(second.ok, true, String(second.error));
    assert.equal(second.ok && second.data.created, false);
    if (second.ok && !second.data.created) {
      assert.equal(second.data.duplicate.id, created.ok ? created.data.contact.id : "");
    }
    assert.equal(await countPeople(first.phone), 1, "one person row");
  });

  test("a duplicate email is caught", async () => {
    const first = person("email");
    const created = await createLead(clientA, tenantA, { ...first, source: "manual" });
    assert.equal(created.ok, true, String(created.error));

    const second = await createLead(clientA, tenantA, {
      name: "Email Twin",
      phone: `+1555${String(stamp).slice(-6)}99`,
      email: first.email,
      source: "manual",
    });
    assert.equal(second.ok, true, String(second.error));
    assert.equal(second.ok && second.data.created, false);
    assert.equal(await countByEmail(first.email), 1, "one person row for the email");
  });

  test("a new person is written with no due date", async () => {
    const input = person("new");
    const created = await createLead(clientA, tenantA, { ...input, source: "manual" });
    assert.equal(created.ok, true, String(created.error));
    if (!created.ok || !created.data.created) throw new Error("the lead was not created");

    assert.equal(created.data.contact.lifecycle, "lead");
    assert.equal(created.data.contact.source, "manual");

    const card = await service
      .from("opportunities")
      .select("id, next_action, action_due, contact_id")
      .eq("id", created.data.cardId)
      .single();
    assert.equal(card.error, null, String(card.error));
    assert.equal(card.data?.next_action, "Review this lead");
    assert.equal(card.data?.action_due, null, "a lead with no date saves");
    assert.equal(card.data?.contact_id, created.data.contact.id);
  });

  test("the source cannot change after intake", async () => {
    const input = person("source");
    const created = await createLead(clientA, tenantA, { ...input, source: "manual" });
    assert.equal(created.ok, true, String(created.error));
    if (!created.ok || !created.data.created) throw new Error("the lead was not created");

    const changed = await clientA
      .from("contacts")
      .update({ source: "booking" })
      .eq("id", created.data.contact.id)
      .select("id");
    assert.notEqual(changed.error, null);
    assert.match(changed.error?.message ?? "", /source cannot change/);

    const person_ = await service
      .from("contacts")
      .select("source")
      .eq("id", created.data.contact.id)
      .single();
    assert.equal(person_.data?.source, "manual");
  });

  test("a Later lead with no date is refused", async () => {
    const input = person("later");
    const created = await createLead(clientA, tenantA, { ...input, source: "manual" });
    assert.equal(created.ok, true, String(created.error));
    if (!created.ok || !created.data.created) throw new Error("the lead was not created");

    const refused = await clientA.rpc("close_lead", {
      p_contact_id: created.data.contact.id,
      p_state: "later",
      p_reason: null,
      p_later_until: null,
    });
    assert.notEqual(refused.error, null);
    assert.match(refused.error?.message ?? "", /revisit date/);
  });

  test("two intakes at the same moment make one person", async () => {
    const input = person("race");
    const [one, two] = await Promise.all([
      createLead(clientA, tenantA, { ...input, source: "manual" }),
      createLead(clientA, tenantA, { ...input, source: "manual" }),
    ]);
    assert.equal(one.ok, true, String(one.error));
    assert.equal(two.ok, true, String(two.error));
    const created = [one, two].filter((result) => result.ok && result.data.created);
    assert.equal(created.length, 1, "exactly one intake writes the person");
    assert.equal(await countPeople(input.phone), 1, "one person row");
  });

  test("the service role intake used by booking and telephony is allowed", async () => {
    const input = person("service");
    const created = await createLead(service, tenantA, { ...input, source: "booking" });
    assert.equal(created.ok, true, String(created.error));
    assert.equal(created.ok && created.data.created, true);

    const again = await createLead(service, tenantA, { ...input, source: "phone" });
    assert.equal(again.ok, true, String(again.error));
    assert.equal(again.ok && again.data.created, false);
  });

  test("a source outside the tenant list is refused", async () => {
    const input = person("bad-source");
    const refused = await createLead(clientA, tenantA, { ...input, source: "carrier_pigeon" });
    assert.equal(refused.ok, false);
    assert.match(refused.ok ? "" : refused.error.message, /source/);
  });
}
