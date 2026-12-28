import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { copyLinkText } from "../lib/quote-client-link.ts";
import {
  WEBSITE_FORM,
  WEBSITE_FORM_LIMITS,
  WEBSITE_FORM_PAGE,
  isWebsiteFormPageName,
  isWebsiteFormToken,
  websiteFormPageLink,
  websiteFormSchema,
} from "../lib/website-form.ts";

const page = readFileSync("app/f/[token]/page.tsx", "utf8");
const action = readFileSync("app/f/[token]/actions.ts", "utf8");
const reader = readFileSync("lib/db/website-form.ts", "utf8");
const form = readFileSync("components/website-form/WebsiteForm.tsx", "utf8");
const card = readFileSync("components/client/WebsiteFormCard.tsx", "utf8");
const routes = readFileSync("lib/http/guarded-routes.ts", "utf8");
const bookPage = readFileSync("app/book/[slug]/page.tsx", "utf8");
const { sourceLabel } = await import("../lib/utils/format.ts");
const { sourceBucket } = await import("../lib/db/leads-content.ts");
const publicPaths = readFileSync("lib/auth/public-paths.ts", "utf8");

const TOKEN = "a".repeat(48);
const base = { token: TOKEN, name: "Ana", email: "ana@example.com" };

test("the bio page reads one business by page name, and an off page exposes nothing", () => {
  assert.equal(isWebsiteFormPageName("ana-co"), true);
  assert.equal(isWebsiteFormPageName("ana2"), true);
  assert.equal(isWebsiteFormPageName("Ana Co"), false);
  assert.equal(isWebsiteFormPageName("ab"), false);
  assert.equal(isWebsiteFormPageName(""), false);
  assert.equal(
    websiteFormPageLink("ana-co", "https://app.example"),
    "https://app.example/book/ana-co",
  );
  assert.ok(bookPage.includes("getWebsiteFormBusinessByPageName"));
  assert.ok(bookPage.includes('via="page"'));
  assert.ok(bookPage.includes("WEBSITE_FORM_PAGE.unavailable"));
  assert.ok(bookPage.includes("business.data.businessName"));
  assert.ok(reader.includes('if (!isWebsiteFormPageName(pageName)) return { ok: true, data: null };'));
  assert.ok(reader.includes('.eq("slug", pageName)'));
  assert.ok(reader.includes('.not("form_token", "is", null)'));
  assert.ok(publicPaths.includes('\"/book\"'));
});

test("the page takes one message a minute and names the source Booking page", () => {
  assert.match(action, /scope: "public-booking-page", limit: 1, windowSeconds: 60/);
  assert.ok(action.includes('parsed.data.via === "page"'));
  assert.ok(action.includes('source: fromPage ? "booking_page" : "form"'));
  assert.ok(form.includes('via?: "page"'));
  assert.ok(card.includes("WEBSITE_FORM_PAGE.linkLabel"));
  assert.ok(card.includes("CopyClientLinkButton"));
  assert.equal(websiteFormSchema.safeParse({ ...base, via: "page" }).success, true);
  assert.equal(websiteFormSchema.safeParse({ ...base, via: "other" }).success, false);
  assert.equal(sourceLabel("booking_page"), "Booking page");
  assert.equal(sourceBucket("booking_page").label, "From the booking page");
});

test("a bad or an off token shows the not-available page", () => {
  assert.equal(isWebsiteFormToken("nope"), false);
  assert.equal(isWebsiteFormToken("a".repeat(47)), false);
  assert.equal(isWebsiteFormToken(TOKEN), true);
  // No database call runs for a token of the wrong shape.
  assert.ok(
    reader.indexOf("if (!isWebsiteFormToken(token)) return { ok: true, data: null };") <
      reader.indexOf('from("tenants")'),
  );
  // An off link is a missing token, and an inactive business has no form.
  assert.ok(reader.includes('.eq("status", "active")'));
  assert.ok(reader.includes('.update({ form_token: null })'));
  assert.ok(page.includes("<p className=\"text-muted\">{WEBSITE_FORM.unavailable}</p>"));
  assert.equal(WEBSITE_FORM.unavailable, "This form is not available.");
});

test("a filled honeypot and a too-long field are refused", () => {
  const filled = websiteFormSchema.safeParse({ ...base, company: "Acme" });
  assert.equal(filled.success, true);
  assert.ok(action.includes('if ((parsed.data.company ?? "").trim())'));
  assert.ok(action.indexOf("parsed.data.company") < action.indexOf("getWebsiteFormBusiness("));

  const longName = websiteFormSchema.safeParse({ ...base, name: "n".repeat(WEBSITE_FORM_LIMITS.name + 1) });
  const longEmail = websiteFormSchema.safeParse({ ...base, email: `${"e".repeat(250)}@x.com` });
  const longMessage = websiteFormSchema.safeParse({
    ...base,
    message: "m".repeat(WEBSITE_FORM_LIMITS.message + 1),
  });
  assert.equal(longName.success, false);
  assert.equal(longEmail.success, false);
  assert.equal(longMessage.success, false);
  assert.ok(
    action.indexOf("websiteFormSchema.safeParse") < action.indexOf('await enforcePublicAbuseLimit("websiteForm"'),
  );
});

test("the submit takes the business from the token only", () => {
  assert.ok(action.includes("getWebsiteFormBusiness(admin, parsed.data.token)"));
  assert.ok(action.includes("business.data.id"));
  // The request body has no tenant or business field at all.
  assert.equal("businessId" in base, false);
  assert.ok(reader.includes(".eq(\"form_token\", token)"));
  assert.ok(reader.includes('from("tenants")'));
  // The one lead writer, scoped to the token's business.
  assert.ok(reader.includes("createLead(admin, tenantId,"));
});

test("a duplicate email touches the existing lead instead of adding one", () => {
  // A new lead writes one form row; a known person is touched on the same record.
  assert.match(reader, /action: "form\.submitted",[\s\S]*?return \{ ok: true, data: \{ created: true \} \};/);
  const touch = reader.slice(reader.indexOf("const contact = result.data.duplicate;"));
  assert.ok(touch.includes(".update({ last_activity_at: new Date().toISOString() })"));
  assert.ok(touch.includes('.eq("tenant_id", tenantId)'));
  assert.ok(touch.includes('.eq("id", contact.id)'));
  assert.ok(touch.includes('action: "form.submitted"'));
  // No second insert of a contact lives in the form path.
  assert.equal(reader.includes('.from("contacts")\n      .insert'), false);
});

test("the copy button reports copied and failed with the shared lines", async () => {
  const copied = await copyLinkText("https://example.test/f/" + TOKEN, {
    writeText: async () => {},
  });
  assert.equal(copied, true);
  const failed = await copyLinkText("x", {
    writeText: async () => {
      throw new Error("denied");
    },
  });
  assert.equal(failed, false);
  assert.ok(card.includes("<CopyClientLinkButton value={href} />"));
  assert.ok(form.includes("WEBSITE_FORM.sent"));
  assert.equal(WEBSITE_FORM.sent, "Thank you. We will get back to you.");
});

test("the form is a public route with a limit and per-token budget", () => {
  assert.ok(publicPaths.includes('"/f",'));
  const start = routes.indexOf('scope: "public-website-form"');
  assert.ok(start > 0);
  const block = routes.slice(start, start + 240);
  assert.ok(block.includes('methods: ["GET", "POST"]'));
  assert.ok(block.includes("limit: 20"));
  assert.ok(action.includes('scope: "public-website-form-token"'));
  assert.ok(action.includes('enforcePublicAbuseLimit("websiteForm", ip)'));
});
