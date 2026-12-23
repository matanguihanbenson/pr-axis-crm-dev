import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * Quotes. One business reads only its own, the total is the sum of the lines,
 * a quote with no line is refused, a zero price reads "Free", a status button
 * writes the day, and neither another business nor an admin reads a quote.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP quotes test: Supabase environment is not set.");
} else {
  const { createQuote, getQuote, listQuotes, markQuote } = await import("@/lib/db/quotes");
  const { QUOTE_EMPTY, QUOTE_REFUSED, QuoteStatusWords, quotePriceWords, validUntilWords } =
    await import("@/lib/quotes-words").then((mod) => ({
      ...mod,
      QuoteStatusWords: mod.QUOTE_STATUS,
    }));

  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const stamp = Date.now();
  const NOW = new Date("2026-12-14T04:00:00Z");
  const tenants = [];
  const users = [];
  let tenantA;
  let tenantB;
  let clientA;
  let clientB;
  let adminClient;
  let personA;
  let companyA;
  let serviceA;
  let personB;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Quotes QA ${label} ${stamp}`,
        slug: `quotes-qa-${label}-${stamp}`,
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
    const email = `quotes-${label}-${stamp}@example.com`;
    const password = `Quotes-${stamp}`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, String(created.error));
    users.push(created.data.user.id);
    if (tenantId) {
      const member = await service
        .from("tenant_members")
        .insert({ tenant_id: tenantId, user_id: created.data.user.id, role: "client_admin" });
      assert.equal(member.error, null, String(member.error));
      const profile = await service
        .from("profiles")
        .update({ tenant_id: tenantId, active_tenant_id: tenantId })
        .eq("id", created.data.user.id);
      assert.equal(profile.error, null, String(profile.error));
    } else {
      const profile = await service
        .from("profiles")
        .update({ role: "praxis_admin" })
        .eq("id", created.data.user.id);
      assert.equal(profile.error, null, String(profile.error));
    }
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
      .insert({ tenant_id: tenantId, name, phone, source: "manual" })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeService(tenantId, name, priceCents) {
    const { data, error } = await service
      .from("services")
      .insert({
        tenant_id: tenantId,
        name,
        price_cents: priceCents,
        length_minutes: 60,
        is_active: true,
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    clientA = await makeUser(tenantA.id, "a");
    clientB = await makeUser(tenantB.id, "b");
    adminClient = await makeUser(null, "admin");
    personA = await makePerson(tenantA.id, "Quinn Buyer", `+1679${String(stamp).slice(-6)}`);
    const company = await service
      .from("companies")
      .insert({ tenant_id: tenantA.id, name: `Buyer Co ${stamp}` })
      .select("id, name")
      .single();
    assert.equal(company.error, null, String(company.error));
    companyA = company.data;
    const linked = await service
      .from("contacts")
      .update({ company_id: companyA.id })
      .eq("tenant_id", tenantA.id)
      .eq("id", personA);
    assert.equal(linked.error, null, String(linked.error));
    serviceA = await makeService(tenantA.id, `Brake job ${stamp}`, 2500);
    personB = await makePerson(tenantB.id, "Other Buyer", `+1679${String(stamp).slice(-5)}3`);
  });

  afterAll(async () => {
    if (clientA) await clientA.auth.signOut();
    if (clientB) await clientB.auth.signOut();
    if (adminClient) await adminClient.auth.signOut();
    for (const id of tenants) {
      await service.from("quotes").delete().eq("tenant_id", id);
      await service.from("services").delete().eq("tenant_id", id);
      await service.from("contacts").delete().eq("tenant_id", id);
      await service.from("companies").delete().eq("tenant_id", id);
    }
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("the list shows only this business's quotes and its total comes from the lines", async () => {
    const made = await createQuote(clientA, tenantA.id, {
      title: "Brakes and discs",
      contactId: personA,
      serviceId: serviceA,
      validUntil: "2026-12-31",
      note: "Parts arrive on Monday.",
      lines: [
        { description: `Brake pads ${stamp}`, quantity: 2, unitPriceCents: 2500 },
        { description: "Labour", quantity: 1.5, unitPriceCents: 10000 },
      ],
    });
    assert.equal(made.ok, true, JSON.stringify(made));
    assert.equal(made.data.saved, true);

    const listA = await listQuotes(clientA, tenantA.id, "2026-12-31", { status: "draft" });
    assert.equal(listA.ok, true, JSON.stringify(listA));
    if (!listA.ok) return;
    const row = listA.data.find((entry) => entry.id === made.data.id);
    assert.ok(row, "the quote is listed");
    assert.equal(row.totalCents, 20000, "two at 25.00 plus an hour and a half at 100.00");
    assert.equal(row.contactId, personA);
    assert.equal(row.contactName, "Quinn Buyer");
    assert.equal(row.statusWords, QuoteStatusWords.draft);
    assert.equal(row.validUntil, "2026-12-31");

    const byNumber = await listQuotes(clientA, tenantA.id, "2026-12-31", { search: row.number });
    assert.equal(byNumber.ok, true, JSON.stringify(byNumber));
    assert.equal(byNumber.total, 1);
    assert.equal(byNumber.allTotal, 1);
    assert.deepEqual(byNumber.data.map((entry) => entry.id), [row.id]);

    const byTitle = await listQuotes(clientA, tenantA.id, "2026-12-31", { search: "brakes and" });
    assert.equal(byTitle.ok, true);
    assert.deepEqual(byTitle.data.map((entry) => entry.id), [row.id]);

    const byContact = await listQuotes(clientA, tenantA.id, "2026-12-31", { search: "quinn" });
    assert.equal(byContact.ok, true);
    assert.deepEqual(byContact.data.map((entry) => entry.id), [row.id]);

    const none = await listQuotes(clientA, tenantA.id, "2026-12-31", { search: "no such quote" });
    assert.equal(none.ok, true);
    assert.equal(none.total, 0);
    assert.equal(none.allTotal, 1);
    assert.deepEqual(none.data, []);

    const sentNone = await listQuotes(clientA, tenantA.id, "2026-12-31", {
      status: "sent",
      search: "brakes",
    });
    assert.equal(sentNone.ok, true);
    assert.equal(sentNone.total, 0);
    assert.equal(sentNone.allTotal, 1);

    const past = "2027-01-01";
    const expired = await listQuotes(clientA, tenantA.id, past, { status: "expired" });
    assert.equal(expired.ok, true);
    assert.equal(expired.total, 1);
    assert.equal(expired.data[0].id, row.id);
    assert.equal(expired.data[0].expired, true);
    const drafts = await listQuotes(clientA, tenantA.id, past, { status: "draft" });
    assert.equal(drafts.total, 0);
    assert.deepEqual(drafts.data, []);

    const listB = await listQuotes(clientB, tenantB.id);
    assert.equal(listB.ok, true);
    if (!listB.ok) return;
    assert.equal(listB.data.some((entry) => entry.id === made.data.id), false);
  });

  test("a quote gets a short number that counts up inside its business", async () => {
    const first = await createQuote(clientA, tenantA.id, {
      title: `Number one ${stamp}`,
      contactId: null,
      serviceId: null,
      validUntil: null,
      note: null,
      lines: [{ description: "One job", quantity: 1, unitPriceCents: 100 }],
    });
    const second = await createQuote(clientA, tenantA.id, {
      title: `Number two ${stamp}`,
      contactId: null,
      serviceId: null,
      validUntil: null,
      note: null,
      lines: [{ description: "One job", quantity: 1, unitPriceCents: 100 }],
    });
    assert.equal(first.data.saved, true);
    assert.equal(second.data.saved, true);

    const { data: numbers, error } = await service
      .from("quotes")
      .select("number")
      .eq("tenant_id", tenantA.id)
      .in("id", [first.data.id, second.data.id])
      .order("number");
    assert.equal(error, null, String(error));
    assert.deepEqual(
      numbers.map((row) => row.number),
      ["Q-002", "Q-003"],
      "the first quote took Q-001",
    );

    const other = await createQuote(clientB, tenantB.id, {
      title: `Other business ${stamp}`,
      contactId: personB,
      serviceId: null,
      validUntil: null,
      note: null,
      lines: [{ description: "One job", quantity: 1, unitPriceCents: 100 }],
    });
    const { data: otherNumber } = await service
      .from("quotes")
      .select("number")
      .eq("id", other.data.id)
      .single();
    assert.equal(otherNumber.number, "Q-001", "each business counts from one");
  });

  test("a quote with no line is refused and nothing is written", async () => {
    const before = await service
      .from("quotes")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantA.id);
    const refused = await createQuote(clientA, tenantA.id, {
      title: "Nothing in it",
      contactId: null,
      serviceId: null,
      validUntil: null,
      note: null,
      lines: [],
    });
    assert.equal(refused.ok, true, JSON.stringify(refused));
    assert.deepEqual(refused.data, { saved: false, reason: "no-line" });
    assert.equal(QUOTE_REFUSED.noLine, "Add one line before you save the quote.");

    const after = await service
      .from("quotes")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantA.id);
    assert.equal(after.count, before.count, "no quote row is left behind");
  });

  test("a zero unit price reads Free on the line and in the total", async () => {
    const made = await createQuote(clientA, tenantA.id, {
      title: `Free check ${stamp}`,
      contactId: personA,
      serviceId: null,
      validUntil: null,
      note: null,
      lines: [{ description: "Safety check", quantity: 1, unitPriceCents: 0 }],
    });
    assert.equal(made.data.saved, true);

    const detail = await getQuote(clientA, tenantA.id, made.data.id);
    assert.equal(detail.ok, true, JSON.stringify(detail));
    if (!detail.ok || !detail.data) return;
    assert.equal(detail.data.lines[0].unitPriceCents, 0);
    assert.equal(quotePriceWords(0, "USD"), "Free");
    assert.equal(detail.data.totalCents, 0);
    assert.equal(detail.data.contactId, personA);
    assert.equal(detail.data.contactName, "Quinn Buyer");
    assert.equal(detail.data.companyId, companyA.id);
    assert.equal(detail.data.companyName, companyA.name);
    assert.ok(detail.data.createdAt, "the detail carries the creation day for history");
  });

  test("marking a quote writes the status and the day it changed", async () => {
    const made = await createQuote(clientA, tenantA.id, {
      title: `Mark me ${stamp}`,
      contactId: personA,
      serviceId: null,
      validUntil: null,
      note: null,
      lines: [{ description: "One job", quantity: 1, unitPriceCents: 5000 }],
    });
    const id = made.data.id;

    const sent = await markQuote(clientA, tenantA.id, id, "sent", NOW);
    assert.equal(sent.ok, true, JSON.stringify(sent));
    assert.equal(sent.data, true);
    let row = await service.from("quotes").select("status, sent_at, decided_at").eq("id", id).single();
    assert.equal(row.data.status, "sent");
    assert.equal(new Date(row.data.sent_at).toISOString(), NOW.toISOString());
    assert.equal(row.data.decided_at, null);

    const accepted = await markQuote(clientA, tenantA.id, id, "accepted", new Date("2026-12-15T02:00:00Z"));
    assert.equal(accepted.ok, true);
    row = await service.from("quotes").select("status, decided_at").eq("id", id).single();
    assert.equal(row.data.status, "accepted");
    assert.equal(row.data.decided_at, "2026-12-15T02:00:00+00:00");

    const declined = await markQuote(clientA, tenantA.id, id, "declined", NOW);
    assert.equal(declined.ok, true);
    row = await service.from("quotes").select("status").eq("id", id).single();
    assert.equal(row.data.status, "declined");
  });

  test("another business's quote id reads nothing and cannot be marked", async () => {
    const theirs = await createQuote(clientB, tenantB.id, {
      title: `Theirs ${stamp}`,
      contactId: personB,
      serviceId: null,
      validUntil: null,
      note: null,
      lines: [{ description: "One job", quantity: 1, unitPriceCents: 700 }],
    });

    const read = await getQuote(clientA, tenantA.id, theirs.data.id);
    assert.equal(read.ok, true, JSON.stringify(read));
    if (!read.ok) return;
    assert.equal(read.data, null);

    const direct = await clientA.from("quotes").select("id").eq("id", theirs.data.id);
    assert.deepEqual(direct.data, []);

    const marked = await markQuote(clientA, tenantA.id, theirs.data.id, "sent", NOW);
    assert.equal(marked.ok, true);
    if (!marked.ok) return;
    assert.equal(marked.data, false);

    const { data: after } = await service.from("quotes").select("status").eq("id", theirs.data.id).single();
    assert.equal(after.status, "draft");

    const lines = await clientA
      .from("quote_lines")
      .select("id")
      .eq("quote_id", theirs.data.id);
    assert.deepEqual(lines.data, [], "another business's lines read nothing");
  });

  test("the admin role reads no quote", async () => {
    const read = await adminClient.from("quotes").select("id, title");
    assert.equal(read.error, null, String(read.error));
    assert.equal((read.data ?? []).length, 0, `admin read ${read.data?.length ?? "no"} row(s)`);

    const { data: all } = await service.from("quotes").select("id").eq("tenant_id", tenantA.id);
    assert.equal((all ?? []).length > 0, true, "there are tenant rows to hide");

    const insert = await adminClient
      .from("quotes")
      .insert({ tenant_id: tenantA.id, title: "Admin made" })
      .select("id");
    assert.equal((insert.data ?? []).length, 0);
  });

  test("the empty sentences are plain and exact", () => {
    assert.equal(
      QUOTE_EMPTY.list,
      "No quote is made yet. A quote tells a customer what a job costs before you start it. Press New quote to make the first one.",
    );
    assert.equal(validUntilWords("2026-12-31"), "Valid until Dec 31, 2026");
    assert.equal(validUntilWords(null), "No end date");
    assert.equal(QuoteStatusWords.expired, "Expired");
  });

  test("the quote totals count only this business's quotes", async () => {
    const { quoteListSummary } = await import("@/lib/quote-list");
    const title = `Summary scope ${stamp}`;
    const mine = await createQuote(clientA, tenantA.id, {
      title,
      contactId: personA,
      serviceId: null,
      validUntil: null,
      note: null,
      lines: [{ description: "Mine", quantity: 1, unitPriceCents: 7000 }],
    });
    const theirs = await createQuote(clientB, tenantB.id, {
      title,
      contactId: personB,
      serviceId: null,
      validUntil: null,
      note: null,
      lines: [{ description: "Theirs", quantity: 1, unitPriceCents: 90000 }],
    });
    assert.equal(mine.data.saved && theirs.data.saved, true);
    const sentMine = await markQuote(clientA, tenantA.id, mine.data.id, "sent", NOW);
    const sentTheirs = await markQuote(clientB, tenantB.id, theirs.data.id, "sent", NOW);
    assert.equal(sentMine.ok && sentMine.data, true);
    assert.equal(sentTheirs.ok && sentTheirs.data, true);

    const today = "2026-12-14";
    const listA = await listQuotes(clientA, tenantA.id, today, { search: title, timeZone: "Asia/Manila" });
    const listB = await listQuotes(clientB, tenantB.id, today, { search: title, timeZone: "Asia/Manila" });
    assert.equal(listA.ok && listB.ok, true);
    if (!listA.ok || !listB.ok) return;
    assert.deepEqual(listA.data.map((row) => row.id), [mine.data.id]);
    assert.deepEqual(listB.data.map((row) => row.id), [theirs.data.id]);
    const summaryA = quoteListSummary(listA.data, { today, timeZone: "Asia/Manila" });
    const summaryB = quoteListSummary(listB.data, { today, timeZone: "Asia/Manila" });
    assert.equal(summaryA.waitingCount, 1);
    assert.equal(summaryA.waitingCents, 7000);
    assert.equal(summaryA.acceptedMonthCents, 0);
    assert.equal(summaryB.waitingCount, 1);
    assert.equal(summaryB.waitingCents, 90000);
    assert.equal(summaryA.waitingCents === summaryB.waitingCents, false);
  });
}
