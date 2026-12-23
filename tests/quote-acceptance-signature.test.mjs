import { afterAll, beforeAll, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

mock.module("server-only", () => ({}));

/**
 * The customer's signature. An acceptance needs a name and an image, stores
 * both with the accepted instant, flips the status once, and the same name,
 * date and image reach the customer's sheet (the printed PDF) and the
 * business's quote page.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.log("SKIP quote signature test: Supabase environment is not set.");
} else {
  const service = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { writeQuoteLink, getQuoteByToken, acceptQuoteByToken, answerQuoteByToken } = await import(
    "@/lib/db/quote-links"
  );
  const { quoteSheet } = await import("@/lib/quote-sheet");
  const { getQuote } = await import("@/lib/db/quotes");

  const stamp = Date.now();
  const TODAY = "2026-12-14";
  const NOW = new Date("2026-12-14T04:00:00Z");
  const SIGNATURE = `data:image/png;base64,${"A".repeat(64)}`;
  const tenants = [];

  async function makeTenant(label) {
    const { data, error } = await service
      .from("tenants")
      .insert({
        business_name: `Quote Signature ${label} ${stamp}`,
        slug: `quote-signature-${label}-${stamp}`,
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

  async function makePerson(tenantId) {
    const { data, error } = await service
      .from("contacts")
      .insert({
        tenant_id: tenantId,
        name: "Quinn Buyer",
        phone: `+1683${String(stamp).slice(-6)}`,
        email: `quinn-${stamp}@example.com`,
        source: "manual",
      })
      .select("id")
      .single();
    assert.equal(error, null, String(error));
    return data.id;
  }

  async function makeSentQuote(tenant, contactId, token, validUntil = "2026-12-31", linkNow = NOW) {
    const { data, error } = await service
      .from("quotes")
      .insert({
        tenant_id: tenant.id,
        contact_id: contactId,
        title: `Signed job ${stamp}`,
        status: "draft",
        valid_until: validUntil,
        note: null,
      })
      .select("id, number")
      .single();
    assert.equal(error, null, String(error));
    const line = await service.from("quote_lines").insert({
      quote_id: data.id,
      description: "Replace the lock",
      quantity: 1,
      unit_price_cents: 4200,
      position: 0,
    });
    assert.equal(line.error, null, String(line.error));
    const linked = await writeQuoteLink(service, tenant.id, data.id, token, linkNow);
    assert.equal(linked.ok, true);
    assert.equal(linked.data, true);
    return data;
  }

  let tenant;
  let contactId;

  beforeAll(async () => {
    await service; // keep the client referenced before the first test
    const { connectDatabase, databaseUrlFromEnv } = await import("./support/database.mjs");
    const db = connectDatabase(databaseUrlFromEnv());
    await db.unsafe(readFileSync("supabase/migrations/20261223320000_quote_signatures.sql", "utf8"));
    await db.unsafe("notify pgrst, 'reload schema'");
    await db.close();

    tenant = await makeTenant("a");
    contactId = await makePerson(tenant.id);
  });

  afterAll(async () => {
    for (const id of tenants) {
      await service.from("quotes").delete().eq("tenant_id", id);
      await service.from("contacts").delete().eq("tenant_id", id);
    }
    for (const id of tenants) await service.from("tenants").delete().eq("id", id);
  });

  test("an acceptance needs a name and a signature, then stores both with the day", async () => {
    const token = `u1${stamp}${"0".repeat(20)}`.slice(0, 48);
    const quote = await makeSentQuote(tenant, contactId, token);

    const noName = await acceptQuoteByToken(
      service,
      token,
      { signerName: "  ", signatureImage: SIGNATURE },
      TODAY,
      NOW,
    );
    assert.equal(noName.ok, true);
    if (noName.ok) assert.equal(noName.data, "name_required");

    const noImage = await acceptQuoteByToken(
      service,
      token,
      { signerName: "Ana Cruz", signatureImage: "" },
      TODAY,
      NOW,
    );
    assert.equal(noImage.ok, true);
    if (noImage.ok) assert.equal(noImage.data, "signature_required");

    const { data: untouched } = await service
      .from("quotes")
      .select("status, token_used_at, decided_at")
      .eq("id", quote.id)
      .single();
    assert.equal(untouched.status, "sent", "a refused acceptance changes nothing");
    assert.equal(untouched.token_used_at, null);
    const { data: noRows } = await service
      .from("quote_signatures")
      .select("id")
      .eq("quote_id", quote.id);
    assert.equal(noRows.length, 0, "no signature row is written for a refusal");

    const accepted = await acceptQuoteByToken(
      service,
      token,
      { signerName: "Ana Cruz", signatureImage: SIGNATURE },
      TODAY,
      NOW,
    );
    assert.equal(accepted.ok, true);
    if (accepted.ok) assert.equal(accepted.data, "saved");

    const { data: row } = await service
      .from("quotes")
      .select("status, decided_at, token_used_at, answer_source")
      .eq("id", quote.id)
      .single();
    assert.equal(row.status, "accepted", "the quote flips to accepted");
    assert.equal(row.answer_source, "customer");
    assert.equal(new Date(row.decided_at).toISOString(), NOW.toISOString());
    assert.equal(new Date(row.token_used_at).toISOString(), NOW.toISOString());

    const { data: signature } = await service
      .from("quote_signatures")
      .select("quote_id, tenant_id, signer_name, signature_image, accepted_at")
      .eq("quote_id", quote.id)
      .single();
    assert.equal(signature.tenant_id, tenant.id);
    assert.equal(signature.signer_name, "Ana Cruz");
    assert.equal(signature.signature_image, SIGNATURE);
    assert.equal(new Date(signature.accepted_at).toISOString(), NOW.toISOString());

    const again = await acceptQuoteByToken(
      service,
      token,
      { signerName: "Someone Else", signatureImage: SIGNATURE },
      TODAY,
      new Date("2026-12-14T05:00:00Z"),
    );
    assert.equal(again.ok, true);
    if (again.ok) assert.equal(again.data, "used", "a signed quote cannot be signed again");
    const { data: kept } = await service
      .from("quote_signatures")
      .select("signer_name, accepted_at")
      .eq("quote_id", quote.id)
      .single();
    assert.equal(kept.signer_name, "Ana Cruz", "the first signature stands");
    assert.equal(new Date(kept.accepted_at).toISOString(), NOW.toISOString());
  });

  test("the name, date and signature reach the customer sheet and the business quote page", async () => {
    const token = `u2${stamp}${"0".repeat(20)}`.slice(0, 48);
    const quote = await makeSentQuote(tenant, contactId, token);
    await acceptQuoteByToken(
      service,
      token,
      { signerName: "Ana Cruz", signatureImage: SIGNATURE },
      TODAY,
      NOW,
    );

    const viewed = await getQuoteByToken(service, token, TODAY);
    assert.equal(viewed.ok, true);
    if (!viewed.ok) return;
    assert.equal(viewed.data.state, "used");
    assert.equal(viewed.data.answer, "accepted");
    assert.equal(viewed.data.signature?.signerName, "Ana Cruz");
    const sheet = quoteSheet(viewed.data);
    assert.ok(sheet);
    assert.equal(sheet.stateWords, "Accepted");
    assert.equal(sheet.stateLine, "Accepted on Dec 14, 2026");
    assert.equal(sheet.signature?.name, "Ana Cruz");
    assert.equal(sheet.signature?.dateWords, "Dec 14, 2026");
    assert.equal(sheet.signature?.image, SIGNATURE, "the printed PDF carries the signature image");

    const business = await getQuote(service, tenant.id, quote.id, TODAY);
    assert.equal(business.ok, true);
    if (!business.ok || !business.data) return;
    assert.equal(business.data.status, "accepted");
    assert.equal(business.data.signature?.name, "Ana Cruz");
    assert.equal(business.data.signature?.image, SIGNATURE);
    assert.equal(
      new Date(business.data.signature?.signedAt ?? "").toISOString(),
      NOW.toISOString(),
      "the business page names the accepted instant",
    );
  });

  test("an expired or already declined quote refuses a signature", async () => {
    const expiredToken = `u3${stamp}${"0".repeat(20)}`.slice(0, 48);
    const expired = await makeSentQuote(
      tenant,
      contactId,
      expiredToken,
      "2026-12-01",
      new Date("2026-11-30T04:00:00Z"),
    );
    const ended = await acceptQuoteByToken(
      service,
      expiredToken,
      { signerName: "Ana Cruz", signatureImage: SIGNATURE },
      TODAY,
      NOW,
    );
    assert.equal(ended.ok, true);
    if (ended.ok) assert.equal(ended.data, "ended");
    const { data: expiredRows } = await service
      .from("quote_signatures")
      .select("id")
      .eq("quote_id", expired.id);
    assert.equal(expiredRows.length, 0);

    const declinedToken = `u4${stamp}${"0".repeat(20)}`.slice(0, 48);
    const declined = await makeSentQuote(tenant, contactId, declinedToken);
    await answerQuoteByToken(service, declinedToken, "declined", TODAY, NOW);
    const acceptedAfter = await acceptQuoteByToken(
      service,
      declinedToken,
      { signerName: "Ana Cruz", signatureImage: SIGNATURE },
      TODAY,
      NOW,
    );
    assert.equal(acceptedAfter.ok, true);
    if (acceptedAfter.ok) assert.equal(acceptedAfter.data, "used");
    const { data: declinedRows } = await service
      .from("quote_signatures")
      .select("id")
      .eq("quote_id", declined.id);
    assert.equal(declinedRows.length, 0, "a declined quote keeps no signature");
  });
}
