import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { copyLinkText } from "../lib/quote-client-link.ts";
import {
  PAGE_NAME,
  RESERVED_PAGE_NAMES,
  WEBSITE_FORM,
  WEBSITE_FORM_LIMITS,
  WEBSITE_FORM_PAGE,
  isWebsiteFormPageName,
  pageNameProblem,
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
const settingsActions = readFileSync("app/(client)/settings/actions.ts", "utf8");
const migration = readFileSync(
  "supabase/migrations/20261228170000_website_form_page_name.sql",
  "utf8",
);
const { sourceLabel } = await import("../lib/utils/format.ts");
const { sourceBucket } = await import("../lib/db/leads-content.ts");
const publicPaths = readFileSync("lib/auth/public-paths.ts", "utf8");
const notice = readFileSync("lib/mail/lead-notice.ts", "utf8");


const TOKEN = "a".repeat(48);
const base = { token: TOKEN, name: "Ana", email: "ana@example.com" };

test("a page name is checked for length, letters, dashes and reserved words", () => {
  assert.equal(pageNameProblem("ana-co"), null);
  assert.equal(pageNameProblem("ana2"), null);
  assert.equal(pageNameProblem("ab"), PAGE_NAME.tooShort);
  assert.equal(pageNameProblem("a".repeat(41)), PAGE_NAME.tooLong);
  assert.equal(pageNameProblem("Ana-Co"), PAGE_NAME.shape);
  assert.equal(pageNameProblem("ana_co"), PAGE_NAME.shape);
  assert.equal(pageNameProblem("-ana"), PAGE_NAME.dashes);
  assert.equal(pageNameProblem("ana-"), PAGE_NAME.dashes);
  assert.equal(pageNameProblem("ana--co"), PAGE_NAME.dashes);
  assert.equal(pageNameProblem("admin"), PAGE_NAME.reserved);
  for (const word of ["admin", "api", "app", "book", "dashboard", "help", "login", "settings", "signup"]) {
    assert.ok(RESERVED_PAGE_NAMES.includes(word), `${word} is reserved`);
  }
  assert.equal(PAGE_NAME.taken, "That page name is already used.");
  assert.equal(PAGE_NAME.shape, "Use lowercase letters, numbers and dashes.");
});

test("the page name is saved on the business and the page checks it again", () => {
  assert.ok(migration.includes("add column if not exists form_page_name text"));
  assert.match(migration, /tenants_form_page_name_length/);
  assert.match(migration, /tenants_form_page_name_shape/);
  assert.match(
    migration,
    /create unique index if not exists tenants_form_page_name_key[\s\S]*where form_page_name is not null/,
  );
  // A second run finds every part already in place.
  assert.equal(migration.includes("drop "), false);

  // The save checks the rules before any write, and the unique index is the last word.
  assert.ok(
    settingsActions.indexOf("pageNameProblem(name)") <
      settingsActions.indexOf("saveWebsiteFormPageName(supabase"),
  );
  assert.ok(settingsActions.includes("reason === \"page_name_taken\""));
  assert.ok(settingsActions.includes("return { error: PAGE_NAME.taken }"));
  assert.ok(reader.includes("pageNameProblem(pageName)"));
  assert.ok(reader.includes("form_page_name"));
  assert.ok(reader.includes("entry.form_page_name === pageName"));
  assert.ok(reader.includes("!entry.form_page_name && entry.slug === pageName"));

  const card = readFileSync("components/client/WebsiteFormCard.tsx", "utf8");
  assert.ok(card.includes("saveWebsiteFormPageNameAction"));
  assert.ok(card.includes("useOptimisticSave"));
  assert.ok(card.includes("PAGE_NAME.saving"));
  assert.ok(card.includes("toastFailed(\"save the page name\""));
  assert.ok(card.includes("setName(serverName.current)"));
  assert.ok(card.includes("websiteFormPageLink(name.trim() || businessLinkName)"));
});

test("a lead from the page sends one short notice to the business", () => {
  assert.ok(notice.includes('select(\n      "notify_email, business_name'));
  assert.ok(notice.includes('if (tenant.error || !tenant.data || to === "") return { ok: true };'));
  assert.ok(notice.includes('entry.kind === "new_leads"'));
  assert.ok(notice.includes('"lead.note"'));
  assert.ok(notice.includes('"lead.link"'));
  assert.ok(notice.includes("messageKey: `lead-notice:${input.leadId}`"));
  assert.ok(notice.includes("recordActivity"));
  assert.ok(notice.includes('action: "lead.notice_failed"'));
  // The notice follows the lead, after the reply, and never fails the visitor.
  assert.ok(action.indexOf("submitWebsiteForm(admin") < action.indexOf("after(async"));
  assert.ok(action.includes("if (fromPage)"));
  assert.ok(action.includes("sendNewLeadNotice(admin"));

  // The one link is the lead page, and the words name the person, the email
  // and the note without saying they agreed to anything.
  assert.ok(notice.includes('`${origin.replace(/\\/+$/, "")}/leads/${leadId}`'));
  assert.ok(notice.includes("`Name: ${input.name}`"));
  assert.ok(notice.includes("`Email: ${input.email}`"));
  assert.ok(notice.includes("input.note?.trim() || \"They did not write a note.\""));
  assert.ok(notice.includes("`Open the lead: ${input.link}`"));
  assert.ok(notice.includes("New lead: ${name}"));
});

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
  assert.ok(reader.includes("if (!isWebsiteFormPageName(pageName) || pageNameProblem(pageName))"));
  assert.ok(reader.includes('.or(`form_page_name.eq.${pageName},slug.eq.${pageName}`)'));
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
  assert.match(
    reader,
    /action: "form\.submitted",[\s\S]*?data: \{\s*created: true,\s*leadId: result\.data\.contact\.id,/,
  );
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
