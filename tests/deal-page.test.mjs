import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * A deal page carries the facts the app already holds: value, close date, the
 * next action with its due date and owner, the note, the tags, how long it has
 * been quiet, the company, and its activity. Another business's deal reads
 * nothing. The board card says "Quiet for N days" only past a week.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP deal page test: Supabase environment is not set.");
} else {
  const { getDealPage, dealEmpties, DEAL_EMPTY } = await import("@/lib/db/opportunities");
  const labels = await import("@/components/client/pipeline/deal-labels");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const tenants = [];
  const users = [];

  let tenantA;
  let tenantB;
  let clientA;
  let clientB;
  let userIdA;
  let userIdB;
  let emailA;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Deal page QA ${label} ${stamp}`,
        slug: `deal-page-qa-${label}-${stamp}`,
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

  async function makeOwner(tenantId, label) {
    const email = `deal-page-${label}-${stamp}@example.com`;
    const password = `Deal-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    const member = await service
      .from("tenant_members")
      .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
    assert.equal(member.error, null, String(member.error));
    const profile = await service
      .from("profiles")
      .update({ tenant_id: tenantId, active_tenant_id: tenantId })
      .eq("id", created.data.user.id);
    assert.equal(profile.error, null, String(profile.error));
    const signed = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const signIn = await signed.auth.signInWithPassword({ email, password });
    assert.equal(signIn.error, null, String(signIn.error));
    return { client: signed, userId: created.data.user.id, email };
  }

  async function defaultStage(tenantId) {
    const { data: pipeline, error } = await service
      .from("pipelines")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("is_default", true)
      .single();
    assert.equal(error, null, String(error));
    const { data: stage, error: stageError } = await service
      .from("pipeline_stages")
      .select("id")
      .eq("pipeline_id", pipeline.id)
      .order("position")
      .limit(1)
      .single();
    assert.equal(stageError, null, String(stageError));
    return { pipelineId: pipeline.id, stageId: stage.id };
  }

  async function makeContact(tenantId, name, companyId) {
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name,
        phone: `+1668${String(stamp).slice(-6)}`,
        source: "manual",
        lifecycle: "lead",
        company_id: companyId ?? null,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  const day = (offset) => {
    const at = new Date();
    at.setUTCDate(at.getUTCDate() + offset);
    return at.toISOString();
  };

  let dealA;
  let dealEmpty;
  let dealB;
  let ownerName;

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    const ownerA = await makeOwner(tenantA, "a");
    const ownerB = await makeOwner(tenantB, "b");
    clientA = ownerA.client;
    clientB = ownerB.client;
    userIdA = ownerA.userId;
    userIdB = ownerB.userId;
    emailA = ownerA.email;
    ownerName = emailA;

    const { pipelineId, stageId } = await defaultStage(tenantA);
    const other = await defaultStage(tenantB);

    const { data: company, error: companyError } = await service
      .from("companies")
      .insert({ tenant_id: tenantA, name: `Prospect Co ${stamp}` })
      .select("id")
      .single();
    assert.equal(companyError, null, String(companyError));

    const contactId = await makeContact(tenantA, "Deal Person A", company.id);
    const emptyContactId = await makeContact(tenantA, "Deal Person Empty", null);
    const contactB = await makeContact(tenantB, "Deal Person B", null);

    // Quiet for nine days: the deal and the person were last touched nine days ago.
    const quietAt = day(-9);
    const { data: full, error: fullError } = await service
      .from("opportunities")
      .insert({
        tenant_id: tenantA,
        pipeline_id: pipelineId,
        stage_id: stageId,
        contact_id: contactId,
        title: "Full Deal",
        value_amount: 2500,
        value_currency_code: "PHP",
        value_original_amount: 2500,
        value_original_currency: "PHP",
        expected_close_date: day(6).slice(0, 10),
        notes: "They want the work done before the holidays.",
        tags: ["repeat", "urgent"],
        next_action: "Send the quote",
        action_due: day(2).slice(0, 10),
        action_owner: userIdA,
        created_at: day(-12),
        updated_at: quietAt,
      })
      .select("id")
      .single();
    assert.equal(fullError, null, String(fullError));
    dealA = full.id;

    await service.from("contacts").update({ last_activity_at: quietAt }).eq("id", contactId);

    const { data: empty, error: emptyError } = await service
      .from("opportunities")
      .insert({
        tenant_id: tenantA,
        pipeline_id: pipelineId,
        stage_id: stageId,
        contact_id: emptyContactId,
        title: "Empty Deal",
        next_action: "Review this deal",
        created_at: day(-2),
      })
      .select("id")
      .single();
    assert.equal(emptyError, null, String(emptyError));
    dealEmpty = empty.id;

    const { data: foreign, error: foreignError } = await service
      .from("opportunities")
      .insert({
        tenant_id: tenantB,
        pipeline_id: other.pipelineId,
        stage_id: other.stageId,
        contact_id: contactB,
        title: "Other Business Deal",
        next_action: "Review this deal",
        value_amount: 999,
        value_currency_code: "PHP",
      })
      .select("id")
      .single();
    assert.equal(foreignError, null, String(foreignError));
    dealB = foreign.id;

    const { error: messageError } = await service.from("messages").insert({
      tenant_id: tenantA,
      contact_id: contactId,
      channel: "sms",
      direction: "inbound",
      body: "Yes, send the quote today please.",
      status: "delivered",
      sent_at: day(-1),
      created_at: day(-1),
    });
    assert.equal(messageError, null, String(messageError));

    const bookingStart = new Date(day(-4));
    const bookingEnd = new Date(bookingStart.getTime() + 60 * 60_000);
    const { error: bookingError } = await service.from("appointments").insert({
      tenant_id: tenantA,
      contact_id: contactId,
      title: "Walkthrough",
      starts_at: bookingStart.toISOString(),
      ends_at: bookingEnd.toISOString(),
      status: "cancelled",
      created_at: day(-5),
    });
    assert.equal(bookingError, null, String(bookingError));
  });

  afterAll(async () => {
    if (clientA) await clientA.auth.signOut();
    if (clientB) await clientB.auth.signOut();
    for (const id of tenants) {
      await service.from("messages").delete().eq("tenant_id", id);
      await service.from("appointments").delete().eq("tenant_id", id);
      await service.from("opportunities").delete().eq("tenant_id", id);
      await service.from("contacts").delete().eq("tenant_id", id);
      await service.from("companies").delete().eq("tenant_id", id);
      await service.from("audit_log").delete().eq("tenant_id", id);
    }
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  const modules = ["core_crm", "instant_reply", "appointment"];

  test("the page reads only this business's deal", async () => {
    const page = await getDealPage(clientA, tenantA, dealA, modules);
    assert.equal(page.ok, true, JSON.stringify(page));
    if (!page.ok) return;
    assert.equal(page.data?.deal.id, dealA);
    assert.equal(page.data?.deal.title, "Full Deal");
  });

  test("a deal id from another business reads nothing", async () => {
    const page = await getDealPage(clientA, tenantA, dealB, modules);
    assert.equal(page.ok, true, JSON.stringify(page));
    if (!page.ok) return;
    assert.equal(page.data, null);

    // The same id, asked for under the other business's own tenant, reads it.
    const own = await getDealPage(clientB, tenantB, dealB, modules);
    assert.equal(own.ok, true, JSON.stringify(own));
    if (own.ok) assert.equal(own.data?.deal.title, "Other Business Deal");
  });

  test("a deal with value, close date, next action, notes, tags and activity shows all of them", async () => {
    const page = await getDealPage(clientA, tenantA, dealA, ["core_crm", "instant_reply", "appointment"]);
    assert.equal(page.ok, true, JSON.stringify(page));
    if (!page.ok || !page.data) throw new Error("deal did not read");
    const data = page.data;

    assert.equal(data.deal.value_amount, 2500);
    assert.equal(data.deal.value_currency_code, "PHP");
    assert.equal(data.stage.name.length > 0, true);
    assert.equal(data.deal.expected_close_date, day(6).slice(0, 10));
    assert.equal(data.deal.next_action, "Send the quote");
    assert.equal(data.deal.action_due, day(2).slice(0, 10));
    assert.equal(data.owner, ownerName);
    assert.equal(data.deal.notes, "They want the work done before the holidays.");
    assert.deepEqual(data.deal.tags, ["repeat", "urgent"]);
    assert.equal(data.contact.name, "Deal Person A");
    assert.equal(data.contact.company?.name.startsWith("Prospect Co"), true);
    assert.equal(data.quietDays, 9);

    const texts = data.activity.map((line) => line.text);
    assert.equal(texts.includes("Deal created"), true, JSON.stringify(texts));
    assert.equal(
      texts.some((text) => text.startsWith("Reply by text") && text.includes("send the quote")),
      true,
      JSON.stringify(texts),
    );
    assert.equal(
      texts.some((text) => text.startsWith("Booking cancelled")),
      true,
      JSON.stringify(texts),
    );
    // Newest first.
    const times = data.activity.map((line) => line.at);
    assert.deepEqual(times, [...times].sort((a, b) => b.localeCompare(a)));

    // A full deal has nothing to say about an empty block.
    assert.deepEqual(dealEmpties(data), {
      value: null,
      closeDate: null,
      dueDate: null,
      owner: null,
      notes: null,
      tags: null,
      company: null,
      lastActivity: null,
    });
  });

  test("a deal with nothing shows every empty state", async () => {
    const page = await getDealPage(clientA, tenantA, dealEmpty, modules);
    assert.equal(page.ok, true, JSON.stringify(page));
    if (!page.ok || !page.data) throw new Error("deal did not read");
    const data = page.data;

    assert.equal(data.deal.value_amount, null);
    assert.equal(data.deal.expected_close_date, null);
    assert.equal(data.deal.action_due, null);
    assert.equal(data.deal.notes, null);
    assert.deepEqual(data.deal.tags, []);
    assert.equal(data.contact.company, null);
    assert.equal(data.owner, null);

    const empties = dealEmpties(data);
    assert.deepEqual(empties, DEAL_EMPTY);
  });

  test("the board card shows days quiet only past 7 days", () => {
    assert.equal(labels.quietLine(0), null);
    assert.equal(labels.quietLine(7), null);
    assert.equal(labels.quietLine(8), "Quiet for 8 days");
    assert.equal(labels.quietLine(9), "Quiet for 9 days");

    const board = readFileSync("components/client/PipelineView.tsx", "utf8");
    assert.match(board, /quietLine\(/);
    assert.match(board, /quietText/);
    assert.match(board, /closeDateLine\(card\.expected_close_date\)/);
    assert.match(board, /dueLine\(card\.action_due\)/);

    assert.equal(labels.closeDateLine("2027-12-20", new Date("2027-12-01T00:00:00Z")), "Closes 20 Dec");
    assert.equal(
      labels.closeDateLine(day(6).slice(0, 10), new Date(day(0))),
      "Closes in 6 days",
    );
  });
}
