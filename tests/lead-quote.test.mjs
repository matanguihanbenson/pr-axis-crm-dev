import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { LEAD_QUOTE } from "../lib/leads.ts";

const page = readFileSync("app/(client)/leads/[id]/page.tsx", "utf8");
const newQuote = readFileSync("app/(client)/quotes/new/page.tsx", "utf8");
const form = readFileSync("components/client/quotes/QuoteForm.tsx", "utf8");
const quotesReader = readFileSync("lib/db/quotes.ts", "utf8");

test("the lead page presses once to its one quote", () => {
  assert.equal(LEAD_QUOTE.make, "Make a quote");
  assert.equal(LEAD_QUOTE.open, "Open the quote");
  assert.equal(LEAD_QUOTE.quoteBadge("QT-2048"), "Quote QT-2048");
  assert.equal(LEAD_QUOTE.newHref("lead-1"), "/quotes/new?lead=lead-1");
  assert.equal(
    LEAD_QUOTE.noEmail,
    "Add an email to this lead before you make a quote.",
  );

  // Only an owner writes quotes, and only while the Quotes module is on.
  assert.ok(page.includes('can(role, "settings.write")'));
  assert.ok(page.includes('featureKey("core_crm", "quotes")'));
  assert.ok(page.includes("getQuoteForContact(supabase, tenantId, id)"));
  assert.ok(page.includes("<Button href={`/quotes/${leadQuote.id}`}"));
  assert.ok(page.includes("LEAD_QUOTE.open"));
  assert.ok(page.includes("LEAD_QUOTE.newHref(record.id)"));
  assert.ok(page.includes("LEAD_QUOTE.make"));
  // No email on the lead reads plainly instead of starting a quote.
  assert.ok(page.includes("record.email ? ("));
  assert.ok(page.includes("LEAD_QUOTE.noEmail"));
  // The quote number shows on the lead page once it has one.
  assert.ok(page.includes("LEAD_QUOTE.quoteBadge(leadQuote.number)"));
  // Making a quote leaves the lead's status and stage alone.
  const before = page.slice(0, page.indexOf("export default"));
  assert.equal(before.includes("updateLead"), false);
  assert.equal(page.includes("winLeadsAction(record"), false);
});

test("a lead's quote comes from the first quote on its contact", () => {
  assert.ok(quotesReader.includes("export async function getQuoteForContact("));
  const fn = quotesReader.slice(quotesReader.indexOf("getQuoteForContact("));
  assert.ok(fn.includes('.eq("contact_id", contactId)'));
  assert.ok(fn.includes('.order("created_at", { ascending: true })'));
  assert.ok(fn.includes(".limit(1)"));
});

test("the quote create screen fills the person, the title and one line", () => {
  assert.ok(newQuote.includes("z.uuid().optional()"));
  assert.ok(newQuote.includes("getLead(supabase, tenant.id, leadId)"));
  assert.ok(newQuote.includes("lead.company_name?.trim() || lead.name"));
  assert.ok(newQuote.includes("person: { id: lead.id, label: lead.name }"));
  assert.ok(newQuote.includes("lineDescription: (lead.notes ?? \"\").slice(0, 200)"));
  assert.ok(newQuote.includes("seed={record ? seedFromLead(record) : undefined}"));
  // A lead with no email is told before the form opens.
  assert.ok(newQuote.includes("if (record && !record.email)"));
  assert.ok(newQuote.includes("LEAD_QUOTE.noEmailTitle"));
  assert.ok(newQuote.indexOf("if (record && !record.email)") < newQuote.indexOf("<QuoteForm"));
});

test("the seed fills a new quote and keeps it a create", () => {
  assert.ok(form.includes("export type QuoteSeed ="));
  assert.ok(form.includes("seed?: QuoteSeed"));
  assert.ok(form.includes("initial?.title ?? seed?.title ?? \"\""));
  assert.ok(form.includes("initial?.person ?? seed?.person ?? null"));
  assert.ok(form.includes("return [{ ...NEW_LINE(1), description: seed.lineDescription }];"));
  // The amount stays empty for the owner to type.
  assert.equal(form.includes("price: \"0"), false);
  // The save still picks create unless an existing quote is being edited.
  assert.ok(form.includes("initial\n        ? await updateQuoteAction(initial.id, input, initial.updatedAt)\n        : await createQuoteAction(input)"));
});
