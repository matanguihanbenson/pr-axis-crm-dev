import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * A copied quote is a fresh draft with the same customer, lines and note, and
 * the first quote keeps its state and answer. The nudge view names the one
 * thing an open quote needs, keeps answered quotes out, and the chip is hidden
 * at zero.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP quote copy and nudge test: Supabase environment is not set.");
} else {
  process.env.NODE_ENV = "test";
  process.env.MAIL_REPLY_DOMAIN = "mail.example.test";
  process.env.PLATFORM_EMAIL_FROM = "shop@example.com";

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  mock.module("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
  let sessionForAction = null;
  const sessionModule = await import("@/lib/auth/session");
  mock.module("@/lib/auth/session", () => ({
    ...sessionModule,
    getClientSession: async () => sessionForAction,
    getEnabledFeatureKeys: async () => ["core_crm:quotes"],
    getEnabledModuleIds: async () => ["core_crm"],
  }));
  const supabaseServerModule = await import("@/lib/supabase/server");
  mock.module("@/lib/supabase/server", () => ({
    ...supabaseServerModule,
    getServerSupabase: async () => service,
  }));
  const adminModule = await import("@/lib/supabase/admin");
  mock.module("@/lib/supabase/admin", () => ({ ...adminModule, getAdminSupabase: () => service }));

  const { createQuote, getQuote, listQuotes, markQuote } = await import("@/lib/db/quotes");
  const { answerQuoteByToken, writeQuoteLink } = await import("@/lib/db/quote-links");
  const {
    QUOTE_COPY,
    QUOTE_NUDGE,
    QUOTE_SEND,
    quoteNudge,
    quoteNudgeChip,
  } = await import("@/lib/quotes-words");
  const { copyQuoteAction } = await import("@/app/(client)/quotes/actions");
  const { sendQuoteToCustomer } = await import("@/app/(client)/quotes/send");
  const { createTestProvider } = await import("@/lib/mail/providers/test");

  const MAIL_SETTINGS = [
    "mail_minute_limit",
    "mail_tenant_day_limit",
    "mail_plan_day_crm_system",
    "mail_plan_day_full_automate",
    "mail_global_day_limit",
    "mail_cost_micros",
    "mail_warn_percent",
    "mail_global_paused",
  ];
  const mailDefaults = {
    mail_minute_limit: "10",
    mail_tenant_day_limit: "100",
    mail_plan_day_crm_system: "50",
    mail_plan_day_full_automate: "500",
    mail_global_day_limit: "30",
    mail_cost_micros: "250",
    mail_warn_percent: "80",
    mail_global_paused: "false",
  };
  const savedSettings = new Map();

  const stamp = Date.now();
  const TODAY = "2026-12-14";
  const ZONE = "Asia/Manila";
  const NOW = new Date("2026-12-14T04:00:00Z");
  const tenants = [];
  const users = [];
  const clients = [];
  let tenantA;
  let tenantB;
  let tenantC;
  let clientA;
  let clientB;
  let clientC;
  let personA;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Quote Copy ${label} ${stamp}`,
        slug: `quote-copy-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: ZONE,
        currency_code: "USD",
      })
      .select("id, business_name")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data;
  }

  async function makeUser(tenantId, label) {
    const email = `quote-copy-${label}-${stamp}@example.com`;
    const password = `Quote-${stamp}`;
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
    clients.push(signed);
    return signed;
  }

  async function makePerson(tenantId, name, phone) {
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name,
        phone,
        email: `${name.split(" ")[0].toLowerCase()}-${stamp}@example.com`,
        source: "manual",
      })
      .select("id, email")
      .single();
    assert.equal(error, null, String(error));
    return data;
  }

  async function makeQuote(client, tenantId, title, options = {}) {
    const made = await createQuote(client, tenantId, {
      title,
      contactId: options.contactId ?? null,
      serviceId: null,
      validUntil: options.validUntil ?? null,
      note: options.note ?? null,
      lines: options.lines ?? [
        { description: `${title} line`, quantity: 1, unitPriceCents: 4200 },
      ],
    });
    assert.equal(made.ok, true, JSON.stringify(made));
    assert.equal(made.data.saved, true, JSON.stringify(made));
    return made.data.id;
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    tenantC = await makeTenant("c");
    clientA = await makeUser(tenantA.id, "a");
    clientB = await makeUser(tenantB.id, "b");
    clientC = await makeUser(tenantC.id, "c");
    personA = await makePerson(tenantA.id, "Quinn Buyer", `+1680${String(stamp).slice(-6)}`);

    const { data } = await service
      .from("system_settings")
      .select("key, value")
      .in("key", MAIL_SETTINGS);
    for (const row of data ?? []) savedSettings.set(row.key, row.value);
    for (const [key, value] of Object.entries(mailDefaults)) {
      await service.from("system_settings").upsert({ key, value }, { onConflict: "key" });
    }
  });

  afterAll(async () => {
    for (const client of clients) await client.auth.signOut();
    for (const id of tenants) {
      await service.from("quotes").delete().eq("tenant_id", id);
      await service.from("contacts").delete().eq("tenant_id", id);
    }
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
    for (const [key, value] of savedSettings) {
      await service.from("system_settings").upsert({ key, value }, { onConflict: "key" });
    }
  });

  test("a copy is a draft with the same lines and customer, and the original keeps its state and answer", async () => {
    const originalId = await makeQuote(clientA, tenantA.id, `Copy source ${stamp}`, {
      contactId: personA.id,
      validUntil: "2026-12-01",
      note: "Bring the keys.",
      lines: [
        { description: "Replace the lock", quantity: 1, unitPriceCents: 4200 },
        { description: "Extra key", quantity: 2, unitPriceCents: 1500 },
      ],
    });
    const token = `k1${stamp}${"0".repeat(20)}`.slice(0, 48);
    await writeQuoteLink(service, tenantA.id, originalId, token, new Date("2026-11-28T04:00:00Z"));
    const answered = await answerQuoteByToken(service, token, "accepted", "2026-11-29", NOW);
    assert.equal(answered.ok, true);
    if (answered.ok) assert.equal(answered.data, "saved");

    const before = await service
      .from("quotes")
      .select(
        "number, status, valid_until, sent_at, decided_at, answer_source, token, token_used_at, contact_id, title, note",
      )
      .eq("id", originalId)
      .single();
    assert.equal(before.error, null, String(before.error));
    assert.equal(before.data.status, "accepted");
    assert.equal(before.data.answer_source, "customer");
    const beforeLines = await service
      .from("quote_lines")
      .select("description, quantity, unit_price_cents, position")
      .eq("quote_id", originalId)
      .order("position");

    sessionForAction = {
      ok: true,
      data: {
        tenant: {
          id: tenantA.id,
          business_name: tenantA.business_name,
          currency_code: "USD",
          timezone: ZONE,
        },
        role: "client_admin",
      },
    };
    const copied = await copyQuoteAction(originalId);
    assert.equal(copied.error, null, JSON.stringify(copied));
    assert.ok(copied.id);
    assert.notEqual(copied.id, originalId);

    const copy = await service
      .from("quotes")
      .select(
        "number, status, valid_until, sent_at, decided_at, answer_source, token, token_used_at, contact_id, title, note",
      )
      .eq("id", copied.id)
      .single();
    assert.equal(copy.error, null, String(copy.error));
    assert.notEqual(copy.data.number, before.data.number, "the copy has a new quote number");
    assert.equal(copy.data.status, "draft");
    assert.equal(copy.data.valid_until, null, "the copy has no end date until it is sent");
    assert.equal(copy.data.sent_at, null);
    assert.equal(copy.data.decided_at, null);
    assert.equal(copy.data.answer_source, null);
    assert.equal(copy.data.token, null);
    assert.equal(copy.data.token_used_at, null);
    assert.equal(copy.data.contact_id, personA.id, "the same customer");
    assert.equal(copy.data.title, before.data.title);
    assert.equal(copy.data.note, "Bring the keys.");

    const copyLines = await service
      .from("quote_lines")
      .select("description, quantity, unit_price_cents, position")
      .eq("quote_id", copied.id)
      .order("position");
    assert.deepEqual(copyLines.data, beforeLines.data, "the same lines and prices as they stood");

    const detail = await getQuote(clientA, tenantA.id, copied.id, TODAY);
    assert.equal(detail.ok, true);
    if (!detail.ok || !detail.data) return;
    assert.equal(detail.data.statusWords, "Draft");
    assert.equal(detail.data.expired, false);
    assert.equal(detail.data.totalCents, 7200);

    const after = await service
      .from("quotes")
      .select(
        "number, status, valid_until, sent_at, decided_at, answer_source, token, token_used_at, contact_id, title, note",
      )
      .eq("id", originalId)
      .single();
    assert.deepEqual(after.data, before.data, "the original is untouched");
    const afterLines = await service
      .from("quote_lines")
      .select("description, quantity, unit_price_cents, position")
      .eq("quote_id", originalId)
      .order("position");
    assert.deepEqual(afterLines.data, beforeLines.data);
  });

  test("a copy of a closed quote works, and the closed original still refuses a send", async () => {
    const originalId = await makeQuote(clientA, tenantA.id, `Closed source ${stamp}`, {
      contactId: personA.id,
      validUntil: "2026-12-01",
      note: "Cold quote.",
    });
    const token = `l1${stamp}${"0".repeat(20)}`.slice(0, 48);
    await writeQuoteLink(service, tenantA.id, originalId, token, new Date("2026-11-28T04:00:00Z"));
    const answered = await answerQuoteByToken(service, token, "declined", "2026-11-29", NOW);
    assert.equal(answered.ok, true);
    if (answered.ok) assert.equal(answered.data, "saved");

    sessionForAction = {
      ok: true,
      data: {
        tenant: {
          id: tenantA.id,
          business_name: tenantA.business_name,
          currency_code: "USD",
          timezone: ZONE,
        },
        role: "client_admin",
      },
    };
    const copied = await copyQuoteAction(originalId);
    assert.equal(copied.error, null, JSON.stringify(copied));
    assert.ok(copied.id);

    const copy = await service
      .from("quotes")
      .select("status, token, sent_at, decided_at, answer_source, valid_until")
      .eq("id", copied.id)
      .single();
    assert.equal(copy.data.status, "draft");
    assert.equal(copy.data.token, null);
    assert.equal(copy.data.sent_at, null);
    assert.equal(copy.data.decided_at, null);
    assert.equal(copy.data.answer_source, null);
    assert.equal(copy.data.valid_until, null);

    const original = await service
      .from("quotes")
      .select("status, answer_source, token_used_at")
      .eq("id", originalId)
      .single();
    assert.equal(original.data.status, "declined");
    assert.equal(original.data.answer_source, "customer");

    const tenant = {
      id: tenantA.id,
      business_name: tenantA.business_name,
      currency_code: "USD",
    };
    const refused = createTestProvider({ ok: true, providerMessageId: "nope" });
    const originalSend = await sendQuoteToCustomer(service, {
      tenant,
      quoteId: originalId,
      from: "shop@example.com",
      today: TODAY,
      now: NOW,
      provider: refused,
    });
    assert.equal(originalSend.status, "failed");
    assert.equal(originalSend.message, QUOTE_SEND.closed);
    assert.equal(refused.calls.length, 0, "the closed original sends nothing");

    const provider = createTestProvider({ ok: true, providerMessageId: "copy-1" });
    const copySend = await sendQuoteToCustomer(service, {
      tenant,
      quoteId: copied.id,
      from: "shop@example.com",
      today: TODAY,
      now: NOW,
      provider,
    });
    assert.equal(copySend.status, "sent", JSON.stringify(copySend));
    assert.equal(provider.calls.length, 1, "the copy is its own draft and can be sent");

    const originalAfter = await service
      .from("quotes")
      .select("status, answer_source")
      .eq("id", originalId)
      .single();
    assert.equal(originalAfter.data.status, "declined");
    assert.equal(originalAfter.data.answer_source, "customer");
  });

  test("the copy action needs the same write permission as making a quote", async () => {
    const originalId = await makeQuote(clientA, tenantA.id, `Staff copy ${stamp}`, {
      contactId: personA.id,
    });
    const before = await service
      .from("quotes")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantA.id);

    sessionForAction = {
      ok: true,
      data: {
        tenant: {
          id: tenantA.id,
          business_name: tenantA.business_name,
          currency_code: "USD",
          timezone: ZONE,
        },
        role: "client_user",
      },
    };
    const refused = await copyQuoteAction(originalId);
    assert.ok(refused.error, "a staff member cannot copy a quote");
    const after = await service
      .from("quotes")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantA.id);
    assert.equal(after.count, before.count, "no copy is written");

    const page = readFileSync("app/(client)/quotes/page.tsx", "utf8");
    const detailPage = readFileSync("app/(client)/quotes/[id]/page.tsx", "utf8");
    const button = readFileSync("components/client/quotes/CopyQuoteButton.tsx", "utf8");
    assert.ok(page.includes("<CopyQuoteButton"));
    assert.ok(detailPage.includes("<CopyQuoteButton"));
    assert.ok(button.includes("router.push(`/quotes/${result.id}`)"), "the copy opens after it is made");
    assert.equal(QUOTE_COPY.press, "Make a copy");
  });

  test("the nudge view names what is late, keeps answered quotes out, and hides nothing else", async () => {
    const pastId = await makeQuote(clientC, tenantC.id, `Past day ${stamp}`, {
      validUntil: "2026-12-12",
    });
    const sent4Id = await makeQuote(clientC, tenantC.id, `Sent four ${stamp}`);
    await markQuote(clientC, tenantC.id, sent4Id, "sent", new Date("2026-12-10T04:00:00Z"));
    const sent3Id = await makeQuote(clientC, tenantC.id, `Sent three ${stamp}`);
    await markQuote(clientC, tenantC.id, sent3Id, "sent", new Date("2026-12-11T04:00:00Z"));
    const sentTodayId = await makeQuote(clientC, tenantC.id, `Sent today ${stamp}`);
    await markQuote(clientC, tenantC.id, sentTodayId, "sent", new Date("2026-12-14T04:00:00Z"));
    const draftNoExpiryId = await makeQuote(clientC, tenantC.id, `Draft none ${stamp}`);
    const answeredId = await makeQuote(clientC, tenantC.id, `Answered ${stamp}`, {
      validUntil: "2026-12-12",
    });
    await service
      .from("quotes")
      .update({ status: "accepted", decided_at: NOW.toISOString(), answer_source: "owner" })
      .eq("id", answeredId);
    const declinedId = await makeQuote(clientC, tenantC.id, `Declined ${stamp}`);
    await service
      .from("quotes")
      .update({
        status: "declined",
        sent_at: new Date("2026-12-05T04:00:00Z").toISOString(),
        decided_at: NOW.toISOString(),
        answer_source: "owner",
      })
      .eq("id", declinedId);
    const otherTenantId = await makeQuote(clientB, tenantB.id, `Other nudge ${stamp}`);
    await markQuote(clientB, tenantB.id, otherTenantId, "sent", new Date("2026-12-01T04:00:00Z"));

    const nudge = await listQuotes(clientC, tenantC.id, TODAY, {
      status: "nudge",
      timeZone: ZONE,
    });
    assert.equal(nudge.ok, true, JSON.stringify(nudge));
    if (!nudge.ok) return;
    const ids = nudge.data.map((row) => row.id);
    assert.deepEqual(ids.slice().sort(), [pastId, sent4Id].sort(), "only the two quotes that need a nudge");
    assert.equal(nudge.nudgeCount, 2);
    assert.equal(ids.includes(answeredId), false, "an answered quote stays out");
    assert.equal(ids.includes(declinedId), false);
    assert.equal(ids.includes(sentTodayId), false, "a quote sent today with no end date stays out");
    assert.equal(ids.includes(sent3Id), false);
    assert.equal(ids.includes(draftNoExpiryId), false);

    const past = nudge.data.find((row) => row.id === pastId);
    assert.ok(past?.nudge);
    assert.equal(past.nudge.kind, "past");
    assert.equal(past.nudge.words, "Past the valid-until day, 2 days.");
    const sent = nudge.data.find((row) => row.id === sent4Id);
    assert.ok(sent?.nudge);
    assert.equal(sent.nudge.kind, "sent");
    assert.equal(sent.nudge.words, "Sent 4 days ago, no answer.");
    assert.equal(new Date(sent.sentAt).toISOString(), "2026-12-10T04:00:00.000Z");

    const all = await listQuotes(clientC, tenantC.id, TODAY, { timeZone: ZONE });
    assert.equal(all.ok, true);
    if (!all.ok) return;
    assert.equal(all.nudgeCount, 2, "the chip count is the same from every view");
    assert.equal(all.data.some((row) => row.id === otherTenantId), false);

    assert.equal(QUOTE_NUDGE.empty, "Nothing is waiting on you. Every quote is answered or still in time.");
    assert.equal(QUOTE_NUDGE.chip, "Needs a nudge");
    assert.equal(quoteNudgeChip(0), null, "the chip is hidden at zero");
    assert.equal(quoteNudgeChip(3), "Needs a nudge 3");
    assert.equal(
      quoteNudge({
        status: "accepted",
        validUntil: "2026-12-01",
        sentAt: "2026-12-01T04:00:00Z",
        today: TODAY,
        timeZone: ZONE,
      }),
      null,
      "an answered quote needs no nudge",
    );
    const page = readFileSync("app/(client)/quotes/page.tsx", "utf8");
    assert.ok(page.includes("quoteNudgeChip("));
    assert.ok(page.includes("QUOTE_NUDGE.empty"));
    assert.ok(page.includes('status === "nudge" && quote.nudge'));
  });
}
