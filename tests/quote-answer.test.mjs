import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
  const { answerQuoteByToken, getQuoteByToken, writeQuoteLink } = await import(
    "@/lib/db/quote-links"
  );
  const { QUOTE_CUSTOMER, QUOTE_SEND, QUOTE_SHEET, quoteClosed, quoteView } = await import(
    "@/lib/quotes-words"
  );
  const { quoteSheet } = await import("@/lib/quote-sheet");
  const { sendQuoteToCustomer } = await import("@/app/(client)/quotes/send");
  const { makeNewQuoteLinkAction, sendQuoteAction } = await import("@/app/(client)/quotes/actions");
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

    const revisited = await getQuoteByToken(service, token, TODAY);
    assert.equal(revisited.ok, true);
    if (!revisited.ok) return;
    assert.equal(revisited.data.state, "used", "an answered link stays readable");
    assert.equal(revisited.data.answer, "accepted");
    const revisitedSheet = quoteSheet(revisited.data);
    assert.ok(revisitedSheet, "an answered quote keeps its sheet");
    assert.equal(revisitedSheet.stateWords, "Accepted");
    assert.equal(revisitedSheet.stateLine, "Accepted on Dec 14, 2026");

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

  test("a new link replaces the old one and the old link stops working", async () => {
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

  test("a draft quote with a token reads as unknown and accepts no answer", async () => {
    const id = await makeQuote(tenantA.id, personA.id, "2026-12-31", `Draft token ${stamp}`);
    const token = `q1${stamp}${"0".repeat(20)}`.slice(0, 48);
    const { error } = await service.from("quotes").update({ token }).eq("id", id);
    assert.equal(error, null, String(error));

    const before = (
      await service
        .from("quotes")
        .select("status, token, token_used_at, decided_at, answer_source, sent_at")
        .eq("id", id)
        .single()
    ).data;
    assert.equal(before.status, "draft");
    assert.equal(before.token, token);

    const read = await getQuoteByToken(service, token, TODAY);
    assert.equal(read.ok, true);
    if (!read.ok) return;
    assert.equal(read.data.state, "unknown");
    assert.equal(read.data.number, null);
    assert.equal(quoteSheet(read.data), null, "a draft link shows no sheet");

    const wrote = await answerQuoteByToken(service, token, "accepted", TODAY, NOW);
    assert.equal(wrote.ok, true);
    if (!wrote.ok) return;
    assert.equal(wrote.data, "unknown");

    const after = (
      await service
        .from("quotes")
        .select("status, token, token_used_at, decided_at, answer_source, sent_at")
        .eq("id", id)
        .single()
    ).data;
    assert.deepEqual(after, before, "the draft and its unused token are unchanged");
  });

  test("an unsent closed quote with a token reads as unknown and accepts no answer", async () => {
    const id = await makeQuote(tenantA.id, personA.id, "2026-12-31", `Closed unsent ${stamp}`);
    const token = `s1${stamp}${"0".repeat(20)}`.slice(0, 48);
    const { error } = await service
      .from("quotes")
      .update({
        status: "accepted",
        decided_at: NOW.toISOString(),
        answer_source: "owner",
        token,
      })
      .eq("id", id);
    assert.equal(error, null, String(error));

    const before = (
      await service
        .from("quotes")
        .select("status, token, sent_at, token_used_at, decided_at, answer_source")
        .eq("id", id)
        .single()
    ).data;
    assert.equal(before.status, "accepted");
    assert.equal(before.sent_at, null);
    assert.equal(before.token, token);

    const read = await getQuoteByToken(service, token, TODAY);
    assert.equal(read.ok, true);
    if (!read.ok) return;
    assert.equal(read.data.state, "unknown");
    assert.equal(read.data.number, null);
    assert.equal(quoteSheet(read.data), null, "an unsent closed quote shows no sheet");

    const wrote = await answerQuoteByToken(service, token, "declined", TODAY, NOW);
    assert.equal(wrote.ok, true);
    if (!wrote.ok) return;
    assert.equal(wrote.data, "unknown");

    const after = (
      await service
        .from("quotes")
        .select("status, token, sent_at, token_used_at, decided_at, answer_source")
        .eq("id", id)
        .single()
    ).data;
    assert.deepEqual(after, before, "the unsent closed quote and its token are unchanged");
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

  test("the print sheet carries every line and the total from the same reader as the page", async () => {
    const made = await createQuote(clientA, tenantA.id, {
      title: `Sheet ${stamp}`,
      contactId: personA.id,
      serviceId: null,
      validUntil: "2026-12-31",
      note: "Bring the keys.",
      lines: [
        { description: "Replace the lock", quantity: 1, unitPriceCents: 4200 },
        { description: "Extra key", quantity: 2, unitPriceCents: 1500 },
      ],
    });
    assert.equal(made.data.saved, true, JSON.stringify(made));
    await service.from("quotes").update({ created_at: NOW.toISOString() }).eq("id", made.data.id);
    const token = `f1${stamp}${"0".repeat(20)}`.slice(0, 48);
    await writeQuoteLink(service, tenantA.id, made.data.id, token, NOW);

    const viewed = await getQuoteByToken(service, token, TODAY);
    assert.equal(viewed.ok, true);
    if (!viewed.ok) return;
    const sheet = quoteSheet(viewed.data);
    assert.ok(sheet, "an open quote has a sheet");
    assert.equal(sheet.businessName, tenantA.business_name);
    assert.equal(sheet.number, viewed.data.number);
    assert.equal(sheet.title, `Sheet ${stamp}`);
    assert.equal(sheet.personName, "Quinn Buyer");
    assert.equal(sheet.quoteDateWords, "Dec 14, 2026");
    assert.equal(sheet.validUntilDate, "Dec 31, 2026");
    assert.equal(sheet.stateWords, "Open");
    assert.equal(sheet.stateLine, "Open");
    assert.equal(sheet.note, "Bring the keys.");
    assert.deepEqual(
      sheet.lines.map((line) => ({ ...line, id: undefined })),
      [
        {
          id: undefined,
          description: "Replace the lock",
          quantityWords: "1",
          unitPriceWords: "$42.00",
          amountWords: "$42.00",
        },
        {
          id: undefined,
          description: "Extra key",
          quantityWords: "2",
          unitPriceWords: "$15.00",
          amountWords: "$30.00",
        },
      ],
    );
    assert.deepEqual(
      sheet.lines.map((line) => line.id),
      viewed.data.lines.map((line) => line.id),
      "every line the page shows is on the sheet, in the same order",
    );
    assert.equal(sheet.totalWords, "$72.00");
    assert.equal(sheet.totalWords, "$72.00", "the total is the sum of the sheet lines");
  });

  test("a line the page hides is not on the sheet", () => {
    const hidden = {
      id: "l1",
      description: "Hidden line",
      quantity: 1,
      unitPriceCents: 4200,
      position: 0,
      lineTotalCents: 4200,
    };
    const base = {
      state: "unknown",
      answer: "open",
      number: "Q-001",
      title: "A quote",
      businessName: "A business",
      currency: "USD",
      personName: null,
      validUntil: "2026-12-31",
      createdAt: NOW.toISOString(),
      decidedAt: null,
      timeZone: "Asia/Manila",
      note: null,
      totalCents: 4200,
      lines: [hidden],
    };
    assert.equal(quoteSheet(base), null, "an unknown link has no sheet and no lines");
    const shown = quoteSheet({ ...base, state: "open", lines: [] });
    assert.ok(shown);
    assert.deepEqual(shown.lines, [], "a line the page does not show is not on the sheet");
    const one = quoteSheet({ ...base, state: "open" });
    assert.deepEqual(one.lines.map((line) => line.description), ["Hidden line"]);
  });

  test("an expired or answered quote stays readable without answer controls", async () => {
    const expiredId = await makeQuote(tenantA.id, personA.id, "2026-12-01", `Sheet ended ${stamp}`);
    const expiredToken = `h1${stamp}${"0".repeat(20)}`.slice(0, 48);
    await writeQuoteLink(
      service,
      tenantA.id,
      expiredId,
      expiredToken,
      new Date("2026-11-30T04:00:00Z"),
    );
    const ended = await getQuoteByToken(service, expiredToken, TODAY);
    assert.equal(ended.ok, true);
    if (!ended.ok) return;
    assert.equal(ended.data.state, "ended");
    assert.equal(ended.data.answer, "expired");
    const endedSheet = quoteSheet(ended.data);
    assert.ok(endedSheet, "an expired quote still shows its sheet");
    assert.equal(endedSheet.stateWords, "Expired");
    assert.equal(endedSheet.stateLine, "Expired on Dec 1, 2026");
    assert.equal(endedSheet.lines.length, 1);
    assert.equal(endedSheet.totalWords, "$42.00");
    const endedWrite = await answerQuoteByToken(service, expiredToken, "accepted", TODAY, NOW);
    assert.equal(endedWrite.ok, true);
    if (!endedWrite.ok) return;
    assert.equal(endedWrite.data, "ended");

    const acceptedId = await makeQuote(tenantA.id, personA.id, "2026-12-31", `Sheet accepted ${stamp}`);
    const acceptedToken = `i1${stamp}${"0".repeat(20)}`.slice(0, 48);
    await writeQuoteLink(service, tenantA.id, acceptedId, acceptedToken, NOW);
    await answerQuoteByToken(service, acceptedToken, "accepted", TODAY, NOW);
    const accepted = await getQuoteByToken(service, acceptedToken, TODAY);
    assert.equal(accepted.ok, true);
    if (!accepted.ok) return;
    assert.equal(accepted.data.state, "used");
    assert.equal(accepted.data.answer, "accepted");
    const acceptedSheet = quoteSheet(accepted.data);
    assert.ok(acceptedSheet);
    assert.equal(acceptedSheet.stateWords, "Accepted");
    assert.equal(acceptedSheet.stateLine, "Accepted on Dec 14, 2026");

    const declinedId = await makeQuote(tenantA.id, personA.id, "2026-12-31", `Sheet declined ${stamp}`);
    const declinedToken = `j1${stamp}${"0".repeat(20)}`.slice(0, 48);
    await writeQuoteLink(service, tenantA.id, declinedId, declinedToken, NOW);
    await answerQuoteByToken(service, declinedToken, "declined", TODAY, NOW);
    const declined = await getQuoteByToken(service, declinedToken, TODAY);
    assert.equal(declined.ok, true);
    if (!declined.ok) return;
    assert.equal(declined.data.state, "used");
    assert.equal(declined.data.answer, "declined");
    const declinedSheet = quoteSheet(declined.data);
    assert.ok(declinedSheet);
    assert.equal(declinedSheet.stateWords, "Declined");
    assert.equal(declinedSheet.stateLine, "Declined on Dec 14, 2026");
  });

  test("a send on an accepted quote refuses with its sentence and changes nothing", async () => {
    const id = await makeQuote(tenantA.id, personA.id, "2026-12-31", `Accepted send ${stamp}`);
    const token = `m1${stamp}${"0".repeat(20)}`.slice(0, 48);
    await writeQuoteLink(service, tenantA.id, id, token, NOW);
    const answered = await answerQuoteByToken(service, token, "accepted", TODAY, NOW);
    assert.equal(answered.ok, true);
    if (answered.ok) assert.equal(answered.data, "saved");

    const before = (
      await service
        .from("quotes")
        .select("status, token, token_used_at, sent_at, answer_source, decided_at")
        .eq("id", id)
        .single()
    ).data;
    const provider = createTestProvider({ ok: true, providerMessageId: "accepted-nope" });
    const refused = await sendQuoteToCustomer(service, {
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
    assert.equal(refused.status, "failed");
    assert.equal(refused.message, QUOTE_SEND.closed);
    assert.equal(provider.calls.length, 0, "no mail leaves for an accepted quote");
    const after = (
      await service
        .from("quotes")
        .select("status, token, token_used_at, sent_at, answer_source, decided_at")
        .eq("id", id)
        .single()
    ).data;
    assert.deepEqual(after, before, "the accepted quote is unchanged");
  });

  test("a second send reuses the live link", async () => {
    const id = await makeQuote(tenantA.id, personA.id, "2026-12-31", `Reuse link ${stamp}`);
    const tenant = {
      id: tenantA.id,
      business_name: tenantA.business_name,
      currency_code: "USD",
    };
    const first = createTestProvider({ ok: true, providerMessageId: "reuse-1" });
    const sentFirst = await sendQuoteToCustomer(service, {
      tenant,
      quoteId: id,
      from: "shop@example.com",
      today: TODAY,
      now: NOW,
      provider: first,
    });
    assert.equal(sentFirst.status, "sent", JSON.stringify(sentFirst));
    const { data: firstRow } = await service
      .from("quotes")
      .select("token, status")
      .eq("id", id)
      .single();
    assert.ok(firstRow.token);

    const second = createTestProvider({ ok: true, providerMessageId: "reuse-2" });
    const sentAgain = await sendQuoteToCustomer(service, {
      tenant,
      quoteId: id,
      from: "shop@example.com",
      today: TODAY,
      now: new Date("2026-12-14T05:00:00Z"),
      provider: second,
    });
    assert.equal(sentAgain.status, "sent", JSON.stringify(sentAgain));
    assert.ok(first.calls[0].text.includes(`/q/${firstRow.token}`));
    const { data: secondRow } = await service
      .from("quotes")
      .select("token, status, token_used_at")
      .eq("id", id)
      .single();
    assert.equal(secondRow.token, firstRow.token, "the live token is kept, not replaced");
    assert.equal(secondRow.status, "sent");
    assert.equal(secondRow.token_used_at, null);

    const open = await getQuoteByToken(service, firstRow.token, TODAY);
    assert.equal(open.ok, true);
    if (open.ok) assert.equal(open.data.state, "open", "the reused link still works");
  });

  test("Make a new link refuses on a closed quote and replaces a live link", async () => {
    const closedId = await makeQuote(tenantA.id, personA.id, "2026-12-31", `New link closed ${stamp}`);
    const closedToken = `n1${stamp}${"0".repeat(20)}`.slice(0, 48);
    await writeQuoteLink(service, tenantA.id, closedId, closedToken, NOW);
    await answerQuoteByToken(service, closedToken, "accepted", TODAY, NOW);
    const before = (
      await service
        .from("quotes")
        .select("status, token, token_used_at, sent_at, answer_source, decided_at")
        .eq("id", closedId)
        .single()
    ).data;

    sessionForAction = {
      ok: true,
      data: {
        tenant: {
          id: tenantA.id,
          business_name: tenantA.business_name,
          currency_code: "USD",
          timezone: "Asia/Manila",
        },
        role: "client_admin",
      },
    };
    const refusedAction = await makeNewQuoteLinkAction(closedId);
    assert.equal(refusedAction.error, QUOTE_SEND.closed, "the action refuses a closed quote");
    const afterClosed = (
      await service
        .from("quotes")
        .select("status, token, token_used_at, sent_at, answer_source, decided_at")
        .eq("id", closedId)
        .single()
    ).data;
    assert.deepEqual(afterClosed, before, "the closed quote is unchanged");

    const liveId = await makeQuote(tenantA.id, personA.id, "2026-12-31", `New link live ${stamp}`);
    const tenant = {
      id: tenantA.id,
      business_name: tenantA.business_name,
      currency_code: "USD",
    };
    const firstProvider = createTestProvider({ ok: true, providerMessageId: "live-1" });
    const first = await sendQuoteToCustomer(service, {
      tenant,
      quoteId: liveId,
      from: "shop@example.com",
      today: TODAY,
      now: NOW,
      provider: firstProvider,
    });
    assert.equal(first.status, "sent", JSON.stringify(first));
    const { data: firstRow } = await service
      .from("quotes")
      .select("token")
      .eq("id", liveId)
      .single();

    const secondProvider = createTestProvider({ ok: true, providerMessageId: "live-2" });
    const made = await sendQuoteToCustomer(service, {
      tenant,
      quoteId: liveId,
      from: "shop@example.com",
      today: TODAY,
      now: new Date("2026-12-14T05:00:00Z"),
      provider: secondProvider,
      newLink: true,
    });
    assert.equal(made.status, "sent", JSON.stringify(made));
    const { data: secondRow } = await service
      .from("quotes")
      .select("token")
      .eq("id", liveId)
      .single();
    assert.notEqual(secondRow.token, firstRow.token, "a new token is written");
    assert.ok(secondProvider.calls[0].text.includes(`/q/${secondRow.token}`));
    const old = await getQuoteByToken(service, firstRow.token, TODAY);
    assert.equal(old.ok, true);
    if (old.ok) assert.equal(old.data.state, "unknown", "the old link is dead");
    const fresh = await getQuoteByToken(service, secondRow.token, TODAY);
    assert.equal(fresh.ok, true);
    if (fresh.ok) assert.equal(fresh.data.state, "open");
  });

  test("a failed send restores every column the link write changed", async () => {
    const id = await makeQuote(tenantA.id, personA.id, "2026-12-31", `Restore all ${stamp}`);
    const oldToken = `o1${stamp}${"0".repeat(20)}`.slice(0, 48);
    const oldSent = "2026-12-13T01:00:00+00:00";
    const { error } = await service
      .from("quotes")
      .update({
        status: "sent",
        token: oldToken,
        token_used_at: null,
        sent_at: oldSent,
        answer_source: "owner",
      })
      .eq("id", id);
    assert.equal(error, null, String(error));
    const before = (
      await service
        .from("quotes")
        .select("status, token, token_used_at, sent_at, answer_source")
        .eq("id", id)
        .single()
    ).data;

    const bad = createTestProvider({ ok: false, reason: "rejected" });
    const failed = await sendQuoteToCustomer(service, {
      tenant: {
        id: tenantA.id,
        business_name: tenantA.business_name,
        currency_code: "USD",
      },
      quoteId: id,
      from: "shop@example.com",
      today: TODAY,
      now: new Date("2026-12-14T05:00:00Z"),
      provider: bad,
      newLink: true,
    });
    assert.equal(failed.status, "failed", JSON.stringify(failed));
    const after = (
      await service
        .from("quotes")
        .select("status, token, token_used_at, sent_at, answer_source")
        .eq("id", id)
        .single()
    ).data;
    assert.deepEqual(after, before, "status, token, token_used_at, sent_at and answer_source are restored");
  });

  test("a used token cannot be moved to another quote", async () => {
    const usedId = await makeQuote(tenantA.id, personA.id, "2026-12-31", `Used token ${stamp}`);
    const otherId = await makeQuote(tenantA.id, personA.id, "2026-12-31", `Other token ${stamp}`);
    const token = `p1${stamp}${"0".repeat(20)}`.slice(0, 48);
    await writeQuoteLink(service, tenantA.id, usedId, token, NOW);
    await answerQuoteByToken(service, token, "accepted", TODAY, NOW);

    const cleared = await service
      .from("quotes")
      .update({ token: `p2${stamp}${"0".repeat(20)}`.slice(0, 48) })
      .eq("id", usedId);
    assert.ok(cleared.error, "a used quote cannot swap its token");

    const moved = await service.from("quotes").update({ token }).eq("id", otherId);
    assert.ok(moved.error, "another quote cannot take a used token");

    const { data: kept } = await service
      .from("quotes")
      .select("token, token_used_at, status")
      .eq("id", usedId)
      .single();
    assert.equal(kept.token, token);
    assert.ok(kept.token_used_at);
    assert.equal(kept.status, "accepted");
  });

  test("an accepted quote cannot return to sent through the definer function or a direct update", async () => {
    const id = await makeQuote(tenantA.id, personA.id, "2026-12-31", `No return ${stamp}`);
    const token = `r1${stamp}${"0".repeat(20)}`.slice(0, 48);
    await writeQuoteLink(service, tenantA.id, id, token, NOW);
    await answerQuoteByToken(service, token, "accepted", TODAY, NOW);

    const freshToken = `r2${stamp}${"0".repeat(20)}`.slice(0, 48);
    const rpc = await service.rpc("write_quote_link", {
      p_tenant_id: tenantA.id,
      p_quote_id: id,
      p_token: freshToken,
      p_now: NOW.toISOString(),
      p_today: TODAY,
    });
    assert.equal(rpc.error, null, String(rpc.error));
    assert.equal(rpc.data, false, "the definer function refuses an accepted quote");

    const direct = await service.from("quotes").update({ status: "sent" }).eq("id", id);
    assert.ok(direct.error, "the trigger refuses a direct accepted-to-sent update");

    const { data: kept } = await service
      .from("quotes")
      .select("status, token, token_used_at, answer_source")
      .eq("id", id)
      .single();
    assert.equal(kept.status, "accepted");
    assert.equal(kept.token, token);
    assert.ok(kept.token_used_at);
    assert.equal(kept.answer_source, "customer");
  });

  test("the public page shows the read-only lines and keeps answer controls for open quotes", () => {
    const page = readFileSync("app/q/[token]/page.tsx", "utf8");
    assert.ok(page.includes("You answered this quote. The business has your answer."));
    assert.ok(page.includes("This quote has passed its end date. Ask the business for a new one."));
    const openAt = page.indexOf('data.state === "open" ?');
    const answerAt = page.indexOf("<QuoteAnswer token={token} />");
    assert.ok(openAt > 0 && answerAt > openAt, "answer controls render only for an open quote");
    assert.ok(page.includes('data.state === "used"'), "the answered state picks its notice");
    assert.ok(page.includes('data.state === "ended"'), "the expired state picks its notice");
  });

  test("the print press sits with the details, not inside the accept area", () => {
    const page = readFileSync("app/q/[token]/page.tsx", "utf8");
    const answer = readFileSync("components/quote/QuoteAnswer.tsx", "utf8");
    const print = readFileSync("components/quote/QuotePrintButton.tsx", "utf8");
    const css = readFileSync("app/q/[token]/quote-print.css", "utf8");
    assert.equal(QUOTE_SHEET.print, "Print or save this quote");
    assert.ok(page.includes("<QuotePrintButton"));
    assert.ok(page.includes("<QuoteAnswer token={token} />"), "the answer area takes the token only");
    assert.equal(answer.includes("Print"), false, "the accept area has no print press");
    assert.equal(answer.includes("QuotePrintButton"), false);
    assert.ok(print.includes("window.print()"));
    assert.ok(print.includes("QUOTE_SHEET.print"));
    const printAt = page.indexOf("<QuotePrintButton");
    const answerAt = page.indexOf("<QuoteAnswer");
    assert.ok(printAt > 0 && answerAt > printAt, "the print press sits before the answer area");
    assert.ok(css.includes("@media print"));
    assert.ok(css.includes("break-inside: avoid"));
    assert.ok(css.includes("tabular-nums"));
    assert.ok(css.includes("[data-print-hide]"));
  });

  test("a closed quote has no Send again and the action refuses it when called directly", async () => {
    assert.equal(QUOTE_SEND.closed, "This quote is closed. Make a new quote to send again.");
    assert.equal(quoteClosed("sent", "2026-12-01", TODAY, "owner"), true);
    assert.equal(quoteClosed("accepted", "2026-12-31", TODAY, "customer"), true);
    assert.equal(quoteClosed("declined", "2026-12-31", TODAY, "owner"), true);
    assert.equal(quoteClosed("expired", null, TODAY, null), true);
    assert.equal(quoteClosed("sent", "2026-12-31", TODAY, "owner"), false);
    assert.equal(quoteClosed("draft", null, TODAY, null), false);

    const ownerPage = readFileSync("app/(client)/quotes/[id]/page.tsx", "utf8");
    const sendButton = readFileSync("components/client/quotes/SendQuoteButton.tsx", "utf8");
    assert.ok(ownerPage.includes("quoteClosed("));
    assert.ok(ownerPage.includes("closed={closed}"));
    assert.ok(sendButton.includes("if (closed)"), "a closed quote shows no send press");

    sessionForAction = {
      ok: true,
      data: {
        tenant: {
          id: tenantA.id,
          business_name: tenantA.business_name,
          currency_code: "USD",
          timezone: "Asia/Manila",
        },
        role: "client_admin",
      },
    };

    const expiredId = await makeQuote(tenantA.id, personA.id, "2026-12-01", `Closed end ${stamp}`);
    const expiredAction = await sendQuoteAction(expiredId);
    assert.equal(expiredAction.error, QUOTE_SEND.closed, "the action refuses an ended quote");
    const { data: expiredRow } = await service
      .from("quotes")
      .select("token, status")
      .eq("id", expiredId)
      .single();
    assert.equal(expiredRow.token, null);
    assert.equal(expiredRow.status, "draft");

    const usedId = await makeQuote(tenantA.id, personA.id, "2026-12-31", `Closed used ${stamp}`);
    const token = `g1${stamp}${"0".repeat(20)}`.slice(0, 48);
    await writeQuoteLink(service, tenantA.id, usedId, token, NOW);
    await answerQuoteByToken(service, token, "declined", TODAY, NOW);
    const usedAction = await sendQuoteAction(usedId);
    assert.equal(usedAction.error, QUOTE_SEND.closed, "the action refuses a used quote");
    const { data: usedRow } = await service
      .from("quotes")
      .select("token, status")
      .eq("id", usedId)
      .single();
    assert.equal(usedRow.token, token, "no new link replaces the old one");
    assert.equal(usedRow.status, "declined");
  });

  test("a send racing a customer answer refuses and keeps the answer", async () => {
    const id = await makeQuote(tenantA.id, personA.id, "2026-12-31", `Race answer ${stamp}`);
    const tenant = {
      id: tenantA.id,
      business_name: tenantA.business_name,
      currency_code: "USD",
    };
    const first = await sendQuoteToCustomer(service, {
      tenant,
      quoteId: id,
      from: "shop@example.com",
      today: TODAY,
      now: NOW,
      provider: createTestProvider({ ok: true, providerMessageId: "race-first" }),
    });
    assert.equal(first.status, "sent", JSON.stringify(first));
    const { data: live } = await service
      .from("quotes")
      .select("token")
      .eq("id", id)
      .single();
    assert.ok(live.token);

    let raced = false;
    let afterAnswer = null;
    const raceAdmin = new Proxy(service, {
      get(target, prop) {
        if (prop === "rpc") {
          return (fn, args, options) => {
            if (fn !== "write_quote_link" || raced) return target.rpc(fn, args, options);
            raced = true;
            return (async () => {
              const answered = await answerQuoteByToken(
                service,
                live.token,
                "accepted",
                TODAY,
                new Date("2026-12-14T05:00:00Z"),
              );
              assert.equal(answered.ok, true, JSON.stringify(answered));
              afterAnswer = (
                await service
                  .from("quotes")
                  .select("status, token, token_used_at, decided_at, answer_source, sent_at")
                  .eq("id", id)
                  .single()
              ).data;
              return target.rpc(fn, args, options);
            })();
          };
        }
        const value = Reflect.get(target, prop, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });

    const provider = createTestProvider({ ok: true, providerMessageId: "race-second" });
    const racedSend = await sendQuoteToCustomer(raceAdmin, {
      tenant,
      quoteId: id,
      from: "shop@example.com",
      today: TODAY,
      now: new Date("2026-12-14T05:00:00Z"),
      provider,
      newLink: true,
    });
    assert.equal(raced, true, "the answer lands between the send's read and its write");
    assert.equal(racedSend.status, "failed");
    assert.equal(racedSend.message, QUOTE_SEND.closed);
    assert.equal(provider.calls.length, 0, "no mail leaves after the customer answered");
    assert.ok(afterAnswer, "the answer row was read after it was saved");
    const after = (
      await service
        .from("quotes")
        .select("status, token, token_used_at, decided_at, answer_source, sent_at")
        .eq("id", id)
        .single()
    ).data;
    assert.deepEqual(after, afterAnswer, "the customer's answer and used token are kept");
  });

  test("a double press of Send sends one mail and refuses the second send", async () => {
    const id = await makeQuote(tenantA.id, personA.id, "2026-12-31", `Double press ${stamp}`);
    const tenant = {
      id: tenantA.id,
      business_name: tenantA.business_name,
      currency_code: "USD",
    };
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    let writes = 0;
    const doubleAdmin = new Proxy(service, {
      get(target, prop) {
        if (prop === "rpc") {
          return (fn, args, options) => {
            if (fn !== "write_quote_link") return target.rpc(fn, args, options);
            writes += 1;
            return (async () => {
              if (writes === 1) await gate;
              else if (writes === 2) release();
              return target.rpc(fn, args, options);
            })();
          };
        }
        const value = Reflect.get(target, prop, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const first = createTestProvider({ ok: true, providerMessageId: "double-1" });
    const second = createTestProvider({ ok: true, providerMessageId: "double-2" });
    const results = await Promise.all([
      sendQuoteToCustomer(doubleAdmin, {
        tenant,
        quoteId: id,
        from: "shop@example.com",
        today: TODAY,
        now: NOW,
        provider: first,
      }),
      sendQuoteToCustomer(doubleAdmin, {
        tenant,
        quoteId: id,
        from: "shop@example.com",
        today: TODAY,
        now: NOW,
        provider: second,
      }),
    ]);
    assert.equal(writes, 2, "both presses reach the guarded write");
    const sent = results.filter((result) => result.status === "sent");
    const refused = results.filter((result) => result.status === "failed");
    assert.equal(sent.length, 1, JSON.stringify(results));
    assert.equal(refused.length, 1, JSON.stringify(results));
    assert.equal(refused[0].message, QUOTE_SEND.changed);
    assert.equal(
      first.calls.length + second.calls.length,
      1,
      "only one mail leaves for a double press",
    );
    const { data: row } = await service
      .from("quotes")
      .select("status, token, sent_at, token_used_at")
      .eq("id", id)
      .single();
    assert.equal(row.status, "sent");
    assert.ok(row.token);
    assert.ok(row.sent_at);
    assert.equal(row.token_used_at, null);
  });

  test("the Send button locks on the first press and waits for the server", () => {
    const button = readFileSync("components/client/quotes/SendQuoteButton.tsx", "utf8");
    const lockAt = button.indexOf("locked.current = true");
    const pendingAt = button.indexOf("setPending(", lockAt);
    assert.ok(lockAt >= 0 && pendingAt > lockAt, "the lock is taken before the pending render");
    assert.ok(button.includes('type: "loading"'));
    assert.ok(button.includes("QUOTE_SEND.sending"));
    assert.ok(button.includes('isLoading={pending === "send"}'));
    const actionAt = button.indexOf("await sendQuoteAction");
    const successAt = button.indexOf("toast.success(QUOTE_SEND.sent)", actionAt);
    assert.ok(actionAt > 0 && successAt > actionAt, "success shows only after the server confirms");
    assert.equal(
      QUOTE_SEND.changed,
      "This quote changed before the send. Reload the page and check it, then try again.",
    );
  });
}
