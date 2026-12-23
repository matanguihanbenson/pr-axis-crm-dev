import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * Quote chasing and the four strip filters. One chase per quote per business
 * day, plain refusals for answered, expired and already-chased quotes, the
 * quote's own link and sender line, the saved Quote follow up design, and the
 * list filters that match the four strip numbers.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP quote chase test: Supabase environment is not set.");
} else {
  process.env.NODE_ENV = "test";
  process.env.MAIL_REPLY_DOMAIN = "mail.example.test";
  process.env.PLATFORM_EMAIL_FROM = "shop@example.com";

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { createQuote, listQuoteSummaryRows, listQuotes } = await import("@/lib/db/quotes");
  const { answerQuoteByToken, writeQuoteLink } = await import("@/lib/db/quote-links");
  const { saveEmailTemplate } = await import("@/lib/db/email-templates");
  const { newEmailTemplateDraft } = await import("@/lib/email-templates");
  const { EMAIL_STARTER_DESIGNS } = await import("@/lib/email-starter-designs");
  const { chaseQuoteToCustomer } = await import("@/app/(client)/quotes/chase");
  const { QUOTE_STRIP_FILTERS, quoteListSummary } = await import("@/lib/quote-list");
  const { QUOTE_CHASE, quoteChasedWords } = await import("@/lib/quotes-words");
  const { newQuoteToken } = await import("@/lib/mail/quote-send");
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
  const TOMORROW = "2026-12-15";
  const ZONE = "Asia/Manila";
  const NOW = new Date("2026-12-14T04:00:00Z");
  const tenants = [];

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Quote Chase ${label} ${stamp}`,
        slug: `quote-chase-${label}-${stamp}`,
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

  async function makePerson(tenantId, label) {
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name: `Quinn ${label} ${stamp}`,
        phone: `+1680${String(stamp).slice(-6)}`,
        email: `quinn-${label}-${stamp}@example.com`,
        source: "manual",
      })
      .select("id, name, email")
      .single();
    assert.equal(error, null, String(error));
    return data;
  }

  async function makeQuote(tenantId, person, title, options = {}) {
    const made = await createQuote(service, tenantId, {
      title,
      contactId: person.id,
      serviceId: null,
      validUntil: options.validUntil ?? "2026-12-31",
      note: null,
      lines: [
        {
          description: `${title} line`,
          quantity: 1,
          unitPriceCents: options.unitPriceCents ?? 4200,
        },
      ],
    });
    assert.equal(made.ok, true, JSON.stringify(made));
    assert.equal(made.data.saved, true, JSON.stringify(made));
    return made.data.id;
  }

  async function sendQuote(tenantId, quoteId, now = NOW, today = TODAY) {
    const token = newQuoteToken();
    const linked = await writeQuoteLink(service, tenantId, quoteId, token, now, today);
    assert.equal(linked.ok, true, JSON.stringify(linked));
    assert.equal(linked.data, true, JSON.stringify(linked));
    return token;
  }

  function tenantFor(tenant) {
    return {
      id: tenant.id,
      business_name: tenant.business_name,
      currency_code: "USD",
      timezone: ZONE,
    };
  }

  beforeAll(async () => {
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
    for (const id of tenants) {
      await service.from("email_templates").delete().eq("tenant_id", id);
      await service.from("quotes").delete().eq("tenant_id", id);
      await service.from("contacts").delete().eq("tenant_id", id);
    }
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
    for (const [key, value] of savedSettings) {
      await service.from("system_settings").upsert({ key, value }, { onConflict: "key" });
    }
  });

  test("one chase per day uses the quote link and sender line, then refuses the same day", async () => {
    const tenant = await makeTenant("daily");
    const person = await makePerson(tenant.id, "daily");
    const quoteId = await makeQuote(tenant.id, person, `Daily chase ${stamp}`, {
      unitPriceCents: 4200,
    });
    const token = await sendQuote(tenant.id, quoteId);

    const first = createTestProvider({ ok: true, providerMessageId: "chase-1" });
    const sent = await chaseQuoteToCustomer(service, {
      tenant: tenantFor(tenant),
      quoteId,
      from: "shop@example.com",
      today: TODAY,
      timeZone: ZONE,
      now: NOW,
      provider: first,
    });
    assert.equal(sent.status, "sent", JSON.stringify(sent));
    assert.equal(sent.usedTemplate, false);
    assert.equal(first.calls.length, 1);
    assert.ok(first.calls[0].text.includes(`/q/${token}`), "the chase uses the quote's own link");
    assert.ok(first.calls[0].from.includes(tenant.business_name), "the sender line names the business");
    assert.ok(first.calls[0].envelope.to.includes(person.email));

    const { data: stored } = await service
      .from("quotes")
      .select("last_chased_at")
      .eq("id", quoteId)
      .single();
    assert.equal(new Date(stored.last_chased_at).toISOString(), NOW.toISOString());

    const listed = await listQuotes(service, tenant.id, TODAY, { timeZone: ZONE });
    assert.equal(listed.ok, true, JSON.stringify(listed));
    if (!listed.ok) return;
    const row = listed.data.find((entry) => entry.id === quoteId);
    assert.ok(row);
    assert.equal(new Date(row.lastChasedAt).toISOString(), NOW.toISOString());
    assert.equal(quoteChasedWords(row.lastChasedAt, TODAY, ZONE), QUOTE_CHASE.lastChasedToday);
    assert.equal(quoteChasedWords(row.lastChasedAt, TOMORROW, ZONE), "Last chased Dec 14, 2026");

    const second = createTestProvider({ ok: true, providerMessageId: "chase-2" });
    const refused = await chaseQuoteToCustomer(service, {
      tenant: tenantFor(tenant),
      quoteId,
      from: "shop@example.com",
      today: TODAY,
      timeZone: ZONE,
      now: new Date("2026-12-14T05:00:00Z"),
      provider: second,
    });
    assert.equal(refused.status, "failed");
    assert.equal(refused.message, QUOTE_CHASE.sameDay);
    assert.equal(second.calls.length, 0, "a second same-day press sends no mail");
    const { data: unchanged } = await service
      .from("quotes")
      .select("last_chased_at")
      .eq("id", quoteId)
      .single();
    assert.equal(new Date(unchanged.last_chased_at).toISOString(), NOW.toISOString());

    const third = createTestProvider({ ok: true, providerMessageId: "chase-3" });
    const nextDay = await chaseQuoteToCustomer(service, {
      tenant: tenantFor(tenant),
      quoteId,
      from: "shop@example.com",
      today: TOMORROW,
      timeZone: ZONE,
      now: new Date("2026-12-15T04:00:00Z"),
      provider: third,
    });
    assert.equal(nextDay.status, "sent", JSON.stringify(nextDay));
    assert.equal(third.calls.length, 1);
    const { data: nextStored } = await service
      .from("quotes")
      .select("last_chased_at")
      .eq("id", quoteId)
      .single();
    assert.equal(new Date(nextStored.last_chased_at).toISOString(), "2026-12-15T04:00:00.000Z");
  });

  test("answered and expired quotes refuse with plain lines and no mail", async () => {
    const tenant = await makeTenant("closed");
    const person = await makePerson(tenant.id, "closed");

    const answeredId = await makeQuote(tenant.id, person, `Answered ${stamp}`);
    const answeredToken = await sendQuote(tenant.id, answeredId);
    const answered = await answerQuoteByToken(service, answeredToken, "accepted", TODAY, NOW);
    assert.equal(answered.ok, true, JSON.stringify(answered));
    if (answered.ok) assert.equal(answered.data, "saved");

    const answeredProvider = createTestProvider({ ok: true, providerMessageId: "closed-1" });
    const answeredResult = await chaseQuoteToCustomer(service, {
      tenant: tenantFor(tenant),
      quoteId: answeredId,
      from: "shop@example.com",
      today: TODAY,
      timeZone: ZONE,
      now: NOW,
      provider: answeredProvider,
    });
    assert.equal(answeredResult.status, "failed");
    assert.equal(answeredResult.message, QUOTE_CHASE.answered);
    assert.equal(answeredProvider.calls.length, 0);

    const expiredId = await makeQuote(tenant.id, person, `Expired ${stamp}`);
    await sendQuote(tenant.id, expiredId);
    const { error } = await service
      .from("quotes")
      .update({ valid_until: "2026-12-01" })
      .eq("id", expiredId);
    assert.equal(error, null, String(error));

    const expiredProvider = createTestProvider({ ok: true, providerMessageId: "closed-2" });
    const expiredResult = await chaseQuoteToCustomer(service, {
      tenant: tenantFor(tenant),
      quoteId: expiredId,
      from: "shop@example.com",
      today: TODAY,
      timeZone: ZONE,
      now: NOW,
      provider: expiredProvider,
    });
    assert.equal(expiredResult.status, "failed");
    assert.equal(expiredResult.message, QUOTE_CHASE.expired);
    assert.equal(expiredProvider.calls.length, 0);

    const { data: rows } = await service
      .from("quotes")
      .select("id, last_chased_at")
      .in("id", [answeredId, expiredId]);
    for (const row of rows ?? []) {
      assert.equal(row.last_chased_at, null, "a refused chase writes no last-chased time");
    }
  });

  test("a saved Quote follow up design supplies the chase mail", async () => {
    const tenant = await makeTenant("template");
    const person = await makePerson(tenant.id, "template");
    const design = EMAIL_STARTER_DESIGNS.find((entry) => entry.id === "quote-follow-up");
    assert.ok(design);
    const saved = await saveEmailTemplate(service, tenant.id, {
      ...newEmailTemplateDraft("#60a5fa"),
      name: "Quote follow up",
      kind: "general",
      subject: "A note about {{quote.number}}",
      blocks: design.blocks,
    });
    assert.equal(saved.ok, true, JSON.stringify(saved));

    const quoteId = await makeQuote(tenant.id, person, `Template chase ${stamp}`, {
      unitPriceCents: 4200,
    });
    const token = await sendQuote(tenant.id, quoteId);
    const provider = createTestProvider({ ok: true, providerMessageId: "template-1" });
    const result = await chaseQuoteToCustomer(service, {
      tenant: tenantFor(tenant),
      quoteId,
      from: "shop@example.com",
      today: TODAY,
      timeZone: ZONE,
      now: NOW,
      provider,
    });
    assert.equal(result.status, "sent", JSON.stringify(result));
    assert.equal(result.usedTemplate, true);
    assert.equal(provider.calls.length, 1);
    const call = provider.calls[0];
    const { data: quoteRow } = await service
      .from("quotes")
      .select("number")
      .eq("id", quoteId)
      .single();
    assert.equal(call.subjectText, `A note about ${quoteRow.number}`);
    assert.ok(call.text.includes("I wanted to follow up on quote"));
    assert.ok(call.text.includes(`/q/${token}`));
    assert.ok(call.html?.includes(`/q/${token}`));
    assert.ok(call.from.includes(tenant.business_name));
  });

  test("the four list filters match the four strip numbers", async () => {
    const tenant = await makeTenant("strip");
    const person = await makePerson(tenant.id, "strip");
    const waitingId = await makeQuote(tenant.id, person, `Waiting ${stamp}`, {
      unitPriceCents: 1000,
    });
    await sendQuote(tenant.id, waitingId);

    const draftId = await makeQuote(tenant.id, person, `Draft ${stamp}`, {
      unitPriceCents: 2000,
    });

    const acceptedId = await makeQuote(tenant.id, person, `Accepted ${stamp}`, {
      unitPriceCents: 4000,
    });
    const acceptedToken = await sendQuote(tenant.id, acceptedId);
    const accepted = await answerQuoteByToken(service, acceptedToken, "accepted", TODAY, NOW);
    assert.equal(accepted.ok && accepted.data, "saved");

    const declinedId = await makeQuote(tenant.id, person, `Declined ${stamp}`, {
      unitPriceCents: 8000,
    });
    const declinedToken = await sendQuote(tenant.id, declinedId);
    const declined = await answerQuoteByToken(
      service,
      declinedToken,
      "declined",
      TODAY,
      new Date("2026-12-12T02:00:00Z"),
    );
    assert.equal(declined.ok && declined.data, "saved");

    const expiredId = await makeQuote(tenant.id, person, `Expired month ${stamp}`, {
      unitPriceCents: 16000,
    });
    await sendQuote(tenant.id, expiredId);
    const expiredUpdate = await service
      .from("quotes")
      .update({ valid_until: "2026-12-01" })
      .eq("id", expiredId);
    assert.equal(expiredUpdate.error, null, String(expiredUpdate.error));

    const acceptedOldId = await makeQuote(tenant.id, person, `Accepted old ${stamp}`, {
      unitPriceCents: 32000,
    });
    const oldToken = await sendQuote(
      tenant.id,
      acceptedOldId,
      new Date("2026-11-29T04:00:00Z"),
      "2026-11-29",
    );
    const oldAccepted = await answerQuoteByToken(
      service,
      oldToken,
      "accepted",
      "2026-11-30",
      new Date("2026-11-30T15:59:00Z"),
    );
    assert.equal(oldAccepted.ok && oldAccepted.data, "saved");

    const declinedThisId = await makeQuote(tenant.id, person, `Declined this month ${stamp}`, {
      unitPriceCents: 64000,
    });
    const declinedThisToken = await sendQuote(tenant.id, declinedThisId);
    const declinedThis = await answerQuoteByToken(
      service,
      declinedThisToken,
      "declined",
      TODAY,
      new Date("2026-12-12T02:00:00Z"),
    );
    assert.equal(declinedThis.ok && declinedThis.data, "saved");

    const summaryRows = await listQuoteSummaryRows(service, tenant.id, TODAY, { timeZone: ZONE });
    assert.equal(summaryRows.ok, true, JSON.stringify(summaryRows));
    if (!summaryRows.ok) return;
    const summary = quoteListSummary(summaryRows.data, { today: TODAY, timeZone: ZONE });
    assert.equal(summary.waitingCount, 1);
    assert.equal(summary.waitingCents, 1000);
    assert.equal(summary.acceptedMonthCents, 4000);
    assert.equal(summary.declinedExpiredMonthCents, 88000);
    assert.equal(summary.draftCents, 2000);

    async function idsFor(status) {
      const result = await listQuotes(service, tenant.id, TODAY, { status, timeZone: ZONE });
      assert.equal(result.ok, true, JSON.stringify(result));
      return result.ok ? result.data.map((row) => row.id).sort() : [];
    }
    assert.deepEqual(await idsFor("waiting"), [waitingId]);
    assert.deepEqual(await idsFor("accepted-month"), [acceptedId]);
    assert.deepEqual(await idsFor("drafts"), [draftId]);
    assert.deepEqual(
      await idsFor("declined-expired-month"),
      [declinedId, expiredId, declinedThisId].sort(),
    );
    assert.deepEqual([...QUOTE_STRIP_FILTERS], [
      "waiting",
      "accepted-month",
      "declined-expired-month",
      "drafts",
    ]);
  });
}
