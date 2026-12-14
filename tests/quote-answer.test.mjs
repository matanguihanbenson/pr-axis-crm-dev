import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * The end date and the customer's answer. A quote past its date reads Expired
 * and no press writes it. One link answers once. A resend kills the old link.
 * The customer's answer stands against an owner's press. Another business's
 * token reads the invalid sentence.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP quote answer test: Supabase environment is not set.");
} else {
  process.env.NODE_ENV = "test";
  process.env.MAIL_REPLY_DOMAIN = "mail.example.test";

  const { createQuote, getQuote, listQuotes, markQuote } = await import("@/lib/db/quotes");
  const { answerQuoteByToken, getQuoteByToken, writeQuoteLink } = await import(
    "@/lib/db/quote-links"
  );
  const { QUOTE_CUSTOMER, quoteView } = await import("@/lib/quotes-words");
  const { sendQuoteToCustomer } = await import("@/app/(client)/quotes/send");
  const { createTestProvider } = await import("@/lib/mail/providers/test");

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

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
  const NOW = new Date("2026-12-14T04:00:00Z");
  const tenants = [];
  const users = [];
  let tenantA;
  let tenantB;
  let clientA;
  let personA;
  let personB;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Quote Answer ${label} ${stamp}`,
        slug: `quote-answer-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "Asia/Manila",
        currency_code: "USD",
      })
      .select("id, business_name")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data;
  }

  async function makeUser(tenantId, label) {
    const email = `quote-answer-${label}-${stamp}@example.com`;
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

  async function makeQuote(tenantId, contactId, validUntil, title) {
    const made = await createQuote(
      tenantId === tenantA.id ? clientA : clientBForTest,
      tenantId,
      {
        title,
        contactId,
        serviceId: null,
        validUntil,
        note: null,
        lines: [{ description: `${title} line`, quantity: 1, unitPriceCents: 4200 }],
      },
    );
    assert.equal(made.data.saved, true, JSON.stringify(made));
    return made.data.id;
  }

  let clientBForTest;

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    clientA = await makeUser(tenantA.id, "a");
    clientBForTest = await makeUser(tenantB.id, "b");
    personA = await makePerson(tenantA.id, "Quinn Buyer", `+1680${String(stamp).slice(-6)}`);
    personB = await makePerson(tenantB.id, "Other Buyer", `+1681${String(stamp).slice(-6)}`);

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
    if (clientA) await clientA.auth.signOut();
    if (clientBForTest) await clientBForTest.auth.signOut();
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

  test("a quote past its end date reads Expired and its presses are closed", async () => {
    const id = await makeQuote(tenantA.id, personA.id, "2026-12-01", `Ended ${stamp}`);
    const sent = await markQuote(clientA, tenantA.id, id, "sent", NOW);
    assert.equal(sent.ok, true);
    assert.equal(sent.data, true);

    const list = await listQuotes(clientA, tenantA.id, TODAY);
    assert.equal(list.ok, true, JSON.stringify(list));
    if (!list.ok) return;
    const row = list.data.find((entry) => entry.id === id);
    assert.ok(row);
    assert.equal(row.statusWords, "Expired");
    assert.equal(row.expired, true);

    const detail = await getQuote(clientA, tenantA.id, id, TODAY);
    assert.equal(detail.ok, true);
    if (!detail.ok || !detail.data) return;
    assert.equal(detail.data.statusWords, "Expired");

    const { data: stored } = await service.from("quotes").select("status").eq("id", id).single();
    assert.equal(stored.status, "sent", "the status is read from the date, never stored as expired");

    const pressed = await markQuote(clientA, tenantA.id, id, "accepted", NOW, "owner", TODAY);
    assert.equal(pressed.ok, true);
    assert.equal(pressed.data, false, "an ended quote takes no press");
    const { data: after } = await service.from("quotes").select("status").eq("id", id).single();
    assert.equal(after.status, "sent");

    assert.equal(
      QUOTE_CUSTOMER.ended("Dec 1, 2026"),
      "This quote ended on Dec 1, 2026. Make a new one if the customer still wants it.",
    );
  });

  test("a quote that ends today still holds and takes a press", async () => {
    const id = await makeQuote(tenantA.id, personA.id, TODAY, `Today ${stamp}`);
    const list = await listQuotes(clientA, tenantA.id, TODAY);
    assert.equal(list.ok, true);
    if (!list.ok) return;
    const row = list.data.find((entry) => entry.id === id);
    assert.equal(row.statusWords, "Draft");
    assert.equal(row.expired, false);
    assert.equal(quoteView("sent", TODAY, TODAY, null).expired, false);

    const pressed = await markQuote(clientA, tenantA.id, id, "sent", NOW, "owner", TODAY);
    assert.equal(pressed.data, true);
  });

  test("one customer link answers once and the answer shows with the day", async () => {
    const id = await makeQuote(tenantA.id, personA.id, "2026-12-31", `Answer me ${stamp}`);
    const token = `a1${stamp}${"0".repeat(20)}`.slice(0, 48);
    const linked = await writeQuoteLink(service, tenantA.id, id, token, NOW);
    assert.equal(linked.ok, true);
    assert.equal(linked.data, true);

    const open = await getQuoteByToken(service, token, TODAY);
    assert.equal(open.ok, true);
    if (!open.ok) return;
    assert.equal(open.data.state, "open");
    assert.equal(open.data.businessName, tenantA.business_name);
    assert.equal(open.data.personName, "Quinn Buyer");

    const first = await answerQuoteByToken(service, token, "accepted", TODAY, NOW);
    assert.equal(first.ok, true);
    if (!first.ok) return;
    assert.equal(first.data, "saved");

    const { data: row } = await service
      .from("quotes")
      .select("status, decided_at, answer_source, token_used_at")
      .eq("id", id)
      .single();
    assert.equal(row.status, "accepted");
    assert.equal(row.answer_source, "customer");
    assert.equal(new Date(row.decided_at).toISOString(), NOW.toISOString());
    assert.equal(new Date(row.token_used_at).toISOString(), NOW.toISOString());

    const second = await answerQuoteByToken(
      service,
      token,
      "declined",
      TODAY,
      new Date("2026-12-14T05:00:00Z"),
    );
    assert.equal(second.ok, true);
    if (!second.ok) return;
    assert.equal(second.data, "used", "a link works once");
    const { data: kept } = await service
      .from("quotes")
      .select("status, decided_at")
      .eq("id", id)
      .single();
    assert.equal(kept.status, "accepted", "the second press writes nothing");
    assert.equal(new Date(kept.decided_at).toISOString(), NOW.toISOString());

    const detail = await getQuote(clientA, tenantA.id, id, TODAY);
    assert.equal(detail.ok, true);
    if (!detail.ok || !detail.data) return;
    assert.equal(detail.data.answered, true);
    assert.equal(detail.data.answerSource, "customer");
    assert.equal(new Date(detail.data.answeredAt).toISOString(), NOW.toISOString());
    assert.equal(QUOTE_CUSTOMER.accepted, "Thank you. Your answer is saved. The business will see it and get in touch.");
  });

  test("a resend puts a new link and the old link stops working", async () => {
    const id = await makeQuote(tenantA.id, personA.id, "2026-12-31", `Resend ${stamp}`);
    const first = `b1${stamp}${"0".repeat(20)}`.slice(0, 48);
    await writeQuoteLink(service, tenantA.id, id, first, NOW);

    const second = `b2${stamp}${"0".repeat(20)}`.slice(0, 48);
    const again = await writeQuoteLink(service, tenantA.id, id, second, NOW);
    assert.equal(again.ok, true);

    const old = await getQuoteByToken(service, first, TODAY);
    assert.equal(old.ok, true);
    if (!old.ok) return;
    assert.equal(old.data.state, "unknown", "the old link is dead");

    const fresh = await getQuoteByToken(service, second, TODAY);
    assert.equal(fresh.ok, true);
    if (!fresh.ok) return;
    assert.equal(fresh.data.state, "open");

    const wrote = await answerQuoteByToken(service, first, "accepted", TODAY, NOW);
    assert.equal(wrote.ok, true);
    if (!wrote.ok) return;
    assert.equal(wrote.data, "unknown", "the old link writes nothing");
  });

  test("the customer's answer stands against an owner press", async () => {
    const id = await makeQuote(tenantA.id, personA.id, "2026-12-31", `Stands ${stamp}`);
    const token = `c1${stamp}${"0".repeat(20)}`.slice(0, 48);
    await writeQuoteLink(service, tenantA.id, id, token, NOW);
    await answerQuoteByToken(service, token, "declined", TODAY, NOW);

    const owner = await markQuote(
      clientA,
      tenantA.id,
      id,
      "accepted",
      new Date("2026-12-14T06:00:00Z"),
      "owner",
      TODAY,
    );
    assert.equal(owner.ok, true);
    assert.equal(owner.data, false, "an owner press cannot overwrite the customer");

    const { data: row } = await service.from("quotes").select("status, answer_source").eq("id", id).single();
    assert.equal(row.status, "declined");
    assert.equal(row.answer_source, "customer");
  });

  test("a send writes one link and one mail, and a failed send leaves the quote as it was", async () => {
    const id = await makeQuote(tenantA.id, personA.id, "2026-12-31", `Send ${stamp}`);
    const provider = createTestProvider({ ok: true, providerMessageId: "quote-1" });
    const sent = await sendQuoteToCustomer(service, {
      tenant: {
        id: tenantA.id,
        business_name: tenantA.business_name,
        currency_code: "USD",
      },
      quoteId: id,
      from: "shop@example.com",
      today: TODAY,
      now: NOW,
      provider,
    });
    assert.equal(sent.status, "sent", JSON.stringify(sent));
    assert.equal(provider.calls.length, 1, "one mail leaves");
    const text = provider.calls[0].text;
    assert.ok(text.includes(tenantA.business_name), "the mail names the business");
    assert.ok(text.includes(`Send ${stamp}`), "the mail names the title");
    assert.ok(text.includes("$42.00"), "the mail names the total");
    assert.ok(text.includes("/q/"), "the mail carries the link");

    const { data: sentRow } = await service
      .from("quotes")
      .select("status, token, sent_at")
      .eq("id", id)
      .single();
    assert.equal(sentRow.status, "sent");
    assert.ok(sentRow.token, "a token is written");
    assert.equal(new Date(sentRow.sent_at).toISOString(), NOW.toISOString());
    const opened = await getQuoteByToken(service, sentRow.token, TODAY);
    assert.equal(opened.ok, true);
    if (opened.ok) assert.equal(opened.data.state, "open");

    const againId = await makeQuote(tenantA.id, personA.id, "2026-12-31", `Send fails ${stamp}`);
    const bad = createTestProvider({ ok: false, reason: "rejected" });
    const failed = await sendQuoteToCustomer(service, {
      tenant: {
        id: tenantA.id,
        business_name: tenantA.business_name,
        currency_code: "USD",
      },
      quoteId: againId,
      from: "shop@example.com",
      today: TODAY,
      now: NOW,
      provider: bad,
    });
    assert.equal(failed.status, "failed", JSON.stringify(failed));

    const { data: kept } = await service
      .from("quotes")
      .select("status, token, sent_at")
      .eq("id", againId)
      .single();
    assert.equal(kept.status, "draft", "the quote stays a draft");
    assert.equal(kept.token, null, "no link is left behind");
    assert.equal(kept.sent_at, null);

    const noEmail = await service
      .from("contacts")
      .insert({
        tenant_id: tenantA.id,
        name: "No Mail",
        phone: `+1682${String(stamp).slice(-6)}`,
        email: null,
        source: "manual",
      })
      .select("id")
      .single();
    const noMailId = await makeQuote(tenantA.id, noEmail.data.id, "2026-12-31", `No mail ${stamp}`);
    const quiet = await sendQuoteToCustomer(service, {
      tenant: {
        id: tenantA.id,
        business_name: tenantA.business_name,
        currency_code: "USD",
      },
      quoteId: noMailId,
      from: "shop@example.com",
      today: TODAY,
      now: NOW,
      provider: createTestProvider(),
    });
    assert.equal(quiet.status, "failed");
    assert.equal(quiet.message, "This person has no email address. Add one before you send.");
  });

  test("another business's token shows only that business, and a wrong token reads invalid", async () => {
    const id = await makeQuote(tenantB.id, personB.id, "2026-12-31", `Theirs ${stamp}`);
    const token = `d1${stamp}${"0".repeat(20)}`.slice(0, 48);
    await writeQuoteLink(service, tenantB.id, id, token, NOW);

    const theirs = await getQuoteByToken(service, token, TODAY);
    assert.equal(theirs.ok, true);
    if (!theirs.ok) return;
    assert.equal(theirs.data.state, "open");
    assert.equal(theirs.data.businessName, tenantB.business_name);
    assert.equal(theirs.data.personName, "Other Buyer");
    assert.equal(theirs.data.lines.length, 1);
    assert.equal(theirs.data.lines[0].description, `Theirs ${stamp} line`);

    const wrong = await getQuoteByToken(service, `e1${stamp}${"0".repeat(20)}`.slice(0, 48), TODAY);
    assert.equal(wrong.ok, true);
    if (!wrong.ok) return;
    assert.equal(wrong.data.state, "unknown");
    assert.equal(
      QUOTE_CUSTOMER.invalid,
      "This link is not valid. Ask the business to send a new one.",
    );

    const wrote = await answerQuoteByToken(service, "not-a-real-token-at-all", "accepted", TODAY, NOW);
    assert.equal(wrote.ok, true);
    if (!wrote.ok) return;
    assert.equal(wrote.data, "unknown");
  });
}
