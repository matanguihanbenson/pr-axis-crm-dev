import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { LEAD_QUOTE, leadQuoteLine } from "../lib/leads.ts";

const page = readFileSync("app/(client)/leads/[id]/page.tsx", "utf8");
const newQuote = readFileSync("app/(client)/quotes/new/page.tsx", "utf8");
const form = readFileSync("components/client/quotes/QuoteForm.tsx", "utf8");
const quotesReader = readFileSync("lib/db/quotes.ts", "utf8");
const card = readFileSync("components/client/LeadQuoteCard.tsx", "utf8");
const leadActions = readFileSync("components/client/LeadActions.tsx", "utf8");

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
  assert.ok(newQuote.includes('{ description: (lead.notes ?? "").slice(0, 200), quantity: "1", price: "" }'));
  assert.ok(newQuote.includes("? seedFromLead(record)"));
  assert.ok(newQuote.includes("seed={seed}"));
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
  assert.ok(form.includes("const seeded = (seed?.lines ?? []).filter((line) => line.description.trim() !== \"\");"));
  // The amount stays empty for the owner to type.
  assert.equal(form.includes("price: \"0"), false);
  // The save still picks create unless an existing quote is being edited.
  assert.ok(form.includes(": await createQuoteAction(input)"));
  assert.ok(form.includes("? await updateQuoteAction(initial.id, input, initial.updatedAt)"));
});

const TODAY = "2026-12-28";
const baseQuote = {
  number: "QT-2048",
  validUntil: "2027-01-10",
  sentAt: "2026-12-27T10:00:00Z",
  answerSource: null,
};

test("the lead line says where the quote stands, and moves nothing", () => {
  assert.deepEqual(leadQuoteLine({ ...baseQuote, status: "accepted" }, TODAY), {
    sentence: "Quote QT-2048 is accepted.",
    status: "accepted",
  });
  assert.equal(
    leadQuoteLine({ ...baseQuote, status: "sent" }, TODAY).sentence,
    "Quote QT-2048 is waiting.",
  );
  assert.equal(
    leadQuoteLine({ ...baseQuote, status: "draft", sentAt: null }, TODAY).sentence,
    "Quote QT-2048 is a draft.",
  );
  assert.equal(
    leadQuoteLine({ ...baseQuote, status: "declined", answerSource: "customer" }, TODAY).sentence,
    "Quote QT-2048 was declined.",
  );
  // The end date alone reads expired, through the quote page's own view.
  assert.equal(
    leadQuoteLine({ ...baseQuote, status: "sent", validUntil: "2026-12-20" }, TODAY).sentence,
    "Quote QT-2048 has expired.",
  );
  assert.equal(LEAD_QUOTE.accepted, "Mark won");
  assert.equal(LEAD_QUOTE.startProject, "Start a project from the quote");

  // The page reads the quote's status in the same reader, and adds the one
  // project read only after the quote is accepted.
  assert.ok(quotesReader.includes("status: QuoteStatus"));
  assert.ok(quotesReader.includes("answer_source"));
  assert.ok(page.includes("leadQuoteLine(leadQuote"));
  assert.ok(page.includes("leadQuoteState?.status === \"accepted\""));
  assert.ok(page.indexOf("leadQuoteState?.status === \"accepted\"") < page.indexOf("getProjectForQuote(supabase"));
  assert.ok(page.includes('hideWon={quoteAccepted}'));
  // No stage moves by itself: the page never calls a lead writer.
  assert.equal(page.includes("winLead("), false);
  assert.equal(page.includes("markQuote("), false);
});

test("the accepted quote offers the two presses and starts no stage alone", () => {
  // Mark won is the header's own action, not a second one.
  assert.ok(card.includes("winLeadsAction(["));
  assert.ok(card.includes("companyId: lead.companyId"));
  assert.ok(card.includes("TOAST_COPY.leadWon("));
  // The project press is the quote page's button, with its confirm.
  assert.ok(card.includes("StartProjectButton"));
  assert.ok(card.includes("quoteNumber={quoteNumber}"));
  assert.ok(card.includes("defaultName={quoteTitle}"));
  assert.ok(card.includes("{accepted && !projectId ? ("));
  assert.ok(card.includes("pressLabel={LEAD_QUOTE.startProject}"));
  const startButton = readFileSync("components/client/projects/StartProjectButton.tsx", "utf8");
  assert.ok(startButton.includes("pressLabel = PROJECT_FROM_QUOTE.press"));
  assert.ok(startButton.includes("startProjectFromQuoteAction(quoteId, projectName)"));
  // A project that already exists opens instead of a second start.
  assert.ok(card.includes("Open the project"));
  assert.ok(leadActions.includes("hideWon = false"));
  assert.ok(leadActions.includes("hideWon ? null : ("));
});
