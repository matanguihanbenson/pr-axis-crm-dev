import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * The review form. A request carries one private token, the public page reads
 * the person and the business from that token only, and a review is saved once.
 * With Google chosen the mail carries the Google link and no review row exists.
 */

let sendCalls = [];

mock.module("@/lib/mail/send", () => ({
  sendMail: async (_admin, intent) => {
    sendCalls.push({ to: intent.draft.to, subject: intent.draft.subject, text: intent.draft.text });
    return { ok: true, outboxId: crypto.randomUUID(), providerMessageId: "stub-1", duplicate: false };
  },
}));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.log("SKIP review form test: Supabase environment is not set.");
} else {
  const {
    REVIEW_FORM,
    REVIEW_RECEIVED_EMPTY,
    REVIEW_SETTINGS,
    getReviewInvite,
    getReviewSettings,
    listReturnedReviews,
    openReviewRequest,
    ratingWords,
    reviewBodyWords,
    savePublicReview,
    setReviewSettings,
    validGoogleReviewLink,
  } = await import("@/lib/db/reviews");
  const { askForReview } = await import("@/app/(client)/reviews/ask");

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
  let anaA;
  let benB;

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Review Form QA ${label} ${stamp}`,
        slug: `review-form-qa-${label}-${stamp}`,
        status: "active",
        plan: "crm_system",
        provider: "plivo",
        a2p_status: "not_required",
        timezone: "Asia/Manila",
        review_link: "https://g.page/r/review-form-qa",
      })
      .select("id, business_name")
      .single();
    assert.equal(error, null, String(error));
    tenants.push(data.id);
    return data;
  }

  async function makeUser(tenantId, label) {
    const email = `review-form-${label}-${stamp}@example.com`;
    const password = `ReviewForm-${stamp}`;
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
        email: `${phone.slice(-6)}-${stamp}@example.com`,
        phone,
        source: "manual",
        lifecycle: "won",
        won_at: "2026-11-01T00:00:00Z",
        custom_fields: {},
        tags: [],
        replied: false,
        booked: true,
        no_show: false,
        job_done: true,
      })
      .select("id, name")
      .single();
    assert.equal(error, null, String(error));
    return data;
  }

  async function invite(tenantId, contactId) {
    const opened = await openReviewRequest(service, tenantId, contactId);
    assert.equal(opened.ok, true, JSON.stringify(opened));
    if (!opened.ok) throw new Error("no invite");
    return opened.data;
  }

  beforeAll(async () => {
    tenantA = await makeTenant("a");
    tenantB = await makeTenant("b");
    clientA = await makeUser(tenantA.id, "a");
    clientB = await makeUser(tenantB.id, "b");
    anaA = await makePerson(tenantA.id, "Ana Cruz", `+1681${String(stamp).slice(-6)}`);
    benB = await makePerson(tenantB.id, "Ben Reyes", `+1681${String(stamp).slice(-5)}7`);
  });

  afterAll(async () => {
    if (clientA) await clientA.auth.signOut();
    if (clientB) await clientB.auth.signOut();
    for (const id of tenants) {
      await service.from("reviews").delete().eq("tenant_id", id);
      await service.from("contacts").delete().eq("tenant_id", id);
      await service.from("messages").delete().eq("tenant_id", id);
    }
    for (const id of users) await service.auth.admin.deleteUser(id);
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("a token shows the right person and business and no other", async () => {
    const mine = await invite(tenantA.id, anaA.id);
    const theirs = await invite(tenantB.id, benB.id);

    const shownA = await getReviewInvite(service, mine.token);
    assert.equal(shownA.ok, true, JSON.stringify(shownA));
    if (!shownA.ok) return;
    assert.equal(shownA.data.state, "open");
    assert.equal(shownA.data.businessName, tenantA.business_name);
    assert.equal(shownA.data.firstName, "Ana");
    assert.equal(shownA.data.reviewerName, "Ana Cruz");

    const shownB = await getReviewInvite(service, theirs.token);
    assert.equal(shownB.ok, true, JSON.stringify(shownB));
    if (!shownB.ok) return;
    assert.equal(shownB.data.businessName, tenantB.business_name);
    assert.equal(shownB.data.reviewerName, "Ben Reyes");

    const unknown = await getReviewInvite(service, "not-a-real-token");
    assert.equal(unknown.ok, true, JSON.stringify(unknown));
    if (!unknown.ok) return;
    assert.deepEqual(unknown.data, { state: "unknown" });
    assert.equal(REVIEW_FORM.unknown, "This review link is not valid. Ask the business to send a new one.");
  });

  test("a used token shows its sentence and writes nothing", async () => {
    const made = await invite(tenantA.id, anaA.id);
    const first = await savePublicReview(service, made.token, {
      rating: 5,
      name: "Ana Cruz",
      body: "Fast and friendly.",
    });
    assert.equal(first.ok, true, JSON.stringify(first));
    if (!first.ok) return;
    assert.equal(first.data.saved, true);

    const again = await getReviewInvite(service, made.token);
    assert.equal(again.ok, true);
    if (!again.ok) return;
    assert.deepEqual(again.data, { state: "used" });
    assert.equal(REVIEW_FORM.used, "This review link has already been used.");

    const second = await savePublicReview(service, made.token, {
      rating: 1,
      name: "Someone else",
      body: "Changed my mind.",
    });
    assert.equal(second.ok, true, JSON.stringify(second));
    if (!second.ok) return;
    assert.deepEqual(second.data, { saved: false, reason: "used" });

    const rows = await service.from("reviews").select("rating, reviewer_name, body").eq("token", made.token);
    assert.equal(rows.error, null, String(rows.error));
    assert.equal(rows.data.length, 1);
    assert.equal(rows.data[0].rating, 5);
    assert.equal(rows.data[0].reviewer_name, "Ana Cruz");
  });

  test("a send saves the stars, the name and the words and marks the request answered", async () => {
    const made = await invite(tenantA.id, anaA.id);
    const saved = await savePublicReview(service, made.token, {
      rating: 4,
      name: "Ana C.",
      body: "  Good work on the brakes.  ",
    });
    assert.equal(saved.ok, true, JSON.stringify(saved));
    if (!saved.ok) return;
    assert.equal(saved.data.saved, true);

    const { data: row, error } = await service
      .from("reviews")
      .select("rating, reviewer_name, body, arrived_at, token_used_at, source")
      .eq("token", made.token)
      .single();
    assert.equal(error, null, String(error));
    assert.equal(row.rating, 4);
    assert.equal(row.reviewer_name, "Ana C.");
    assert.equal(row.body, "Good work on the brakes.");
    assert.equal(typeof row.arrived_at, "string");
    assert.equal(typeof row.token_used_at, "string");
    assert.equal(row.source, "ours");

    const person = await service
      .from("contacts")
      .select("review_left")
      .eq("id", anaA.id)
      .single();
    assert.equal(person.data.review_left, true);

    assert.equal(ratingWords(4), "4 out of 5");
    assert.equal(REVIEW_FORM.thanks, "Thank you. Your review has been saved.");
  });

  test("a rating of 0 or 6 is refused", async () => {
    const made = await invite(tenantA.id, anaA.id);
    for (const rating of [0, 6]) {
      const refused = await savePublicReview(service, made.token, { rating, name: "Ana", body: "" });
      assert.equal(refused.ok, true, JSON.stringify(refused));
      if (!refused.ok) return;
      assert.deepEqual(refused.data, { saved: false, reason: "rating" });
    }
    const row = await service.from("reviews").select("rating, arrived_at").eq("token", made.token).single();
    assert.equal(row.data.rating, null);
    assert.equal(row.data.arrived_at, null);
    assert.equal(REVIEW_FORM.badRating, "Choose a star rating from 1 to 5.");

    const noName = await savePublicReview(service, made.token, { rating: 3, name: "  ", body: "" });
    assert.equal(noName.ok, true);
    if (!noName.ok) return;
    assert.deepEqual(noName.data, { saved: false, reason: "name" });
    assert.equal(REVIEW_FORM.badName, "Add the name to show with your review.");
  });

  test("a Google link without https:// is refused", async () => {
    const bad = await setReviewSettings(clientA, tenantA.id, {
      mode: "google",
      link: "g.page/r/review-form-qa",
    });
    assert.equal(bad.ok, true, JSON.stringify(bad));
    if (!bad.ok) return;
    assert.deepEqual(bad.data, { saved: false, reason: "link" });
    assert.equal(
      REVIEW_SETTINGS.badLink,
      "Type the full Google review link. It must start with https:// and a real domain.",
    );

    assert.equal(validGoogleReviewLink("https://g.page/r/abc"), true);
    assert.equal(validGoogleReviewLink("http://g.page/r/abc"), false);
    assert.equal(validGoogleReviewLink("https://localhost"), false);
    assert.equal(validGoogleReviewLink("https://not a domain"), false);

    const good = await setReviewSettings(clientA, tenantA.id, {
      mode: "google",
      link: "https://g.page/r/review-form-qa",
    });
    assert.equal(good.ok, true, JSON.stringify(good));
    if (!good.ok) return;
    assert.deepEqual(good.data, { saved: true });

    const read = await getReviewSettings(clientA, tenantA.id);
    assert.equal(read.ok, true);
    if (!read.ok) return;
    assert.deepEqual(read.data, { mode: "google", link: "https://g.page/r/review-form-qa" });
    assert.equal(
      REVIEW_SETTINGS.googleLine,
      "Reviews left on Google stay on Google. This app does not read them.",
    );
  });

  test("with Google chosen the mail carries the Google link and no review row is created", async () => {
    sendCalls = [];
    const person = await makePerson(tenantA.id, "Gina Google", `+1681${String(stamp).slice(-5)}8`);
    const result = await askForReview(service, {
      tenant: tenantA,
      contactId: person.id,
      from: "bookings@pr-axisdev.com",
    });
    assert.equal(result.status, "sent", JSON.stringify(result));
    assert.equal(sendCalls.length, 1);
    assert.match(sendCalls[0].text, /https:\/\/g\.page\/r\/review-form-qa/);
    assert.doesNotMatch(sendCalls[0].text, /\/review\//);

    const rows = await service.from("reviews").select("id").eq("contact_id", person.id);
    assert.equal(rows.error, null, String(rows.error));
    assert.equal(rows.data.length, 0, "no review row for a Google request");

    const contact = await service
      .from("contacts")
      .select("review_link_sent_at, review_left")
      .eq("id", person.id)
      .single();
    assert.equal(typeof contact.data.review_link_sent_at, "string");
    assert.equal(contact.data.review_left, false);
  });

  test("our review page is offered with a token, and the mail carries that link", async () => {
    sendCalls = [];
    const own = await makeTenant("c");
    tenants.push(own.id);
    const ownerC = await makeUser(own.id, "c");
    const set = await setReviewSettings(ownerC, own.id, { mode: "ours", link: null });
    assert.equal(set.ok, true, JSON.stringify(set));
    const person = await makePerson(own.id, "Olive Ours", `+1681${String(stamp).slice(-5)}9`);
    const result = await askForReview(service, {
      tenant: own,
      contactId: person.id,
      from: "bookings@pr-axisdev.com",
    });
    assert.equal(result.status, "sent", JSON.stringify(result));
    assert.equal(sendCalls.length, 1);
    const match = sendCalls[0].text.match(/https?:\/\/\S+\/review\/([a-f0-9]{32,})/);
    assert.ok(match, `the mail carries the review page link: ${sendCalls[0].text}`);

    const shown = await getReviewInvite(service, match[1]);
    assert.equal(shown.ok, true, JSON.stringify(shown));
    if (!shown.ok) return;
    assert.equal(shown.data.state, "open");
    assert.equal(shown.data.businessName, own.business_name);
  });

  test("the reviews page shows a stars-only review with its sentence", async () => {
    const made = await invite(tenantA.id, anaA.id);
    const saved = await savePublicReview(service, made.token, { rating: 2, name: "Ana Cruz", body: "" });
    assert.equal(saved.ok, true, JSON.stringify(saved));
    assert.equal(reviewBodyWords(null), "Only stars, no words.");
    assert.equal(REVIEW_RECEIVED_EMPTY, "No review has come back yet.");

    const listed = await listReturnedReviews(clientA, tenantA.id);
    assert.equal(listed.ok, true, JSON.stringify(listed));
    if (!listed.ok) return;
    const row = listed.data.find((entry) => entry.id === made.id);
    assert.ok(row, "the stars-only review is on the page");
    assert.equal(row.rating, 2);
    assert.equal(row.ratingWords, "2 out of 5");
    assert.equal(row.reviewerName, "Ana Cruz");
    assert.equal(row.bodyWords, "Only stars, no words.");
    assert.equal(typeof row.arrivedAt, "string");
  });

  test("a review id from another business reads nothing", async () => {
    const theirs = await invite(tenantB.id, benB.id);
    const read = await clientA.from("reviews").select("id").eq("id", theirs.id);
    assert.equal(read.error, null, String(read.error));
    assert.deepEqual(read.data, []);

    const listed = await listReturnedReviews(clientA, tenantA.id);
    assert.equal(listed.ok, true);
    if (!listed.ok) return;
    assert.equal(listed.data.some((row) => row.id === theirs.id), false);
  });
}
