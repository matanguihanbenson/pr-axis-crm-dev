import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  QUOTE_TEMPLATE_COPY,
  QUOTE_TEMPLATE_LIMITS,
  parseQuoteTemplates,
  priceFromCents,
  templateNameProblem,
  templateSeed,
} from "../lib/quote-templates.ts";

const store = readFileSync("lib/db/quote-templates.ts", "utf8");
const actions = readFileSync("app/(client)/quotes/actions.ts", "utf8");
const detail = readFileSync("app/(client)/quotes/[id]/page.tsx", "utf8");
const list = readFileSync("app/(client)/quotes/page.tsx", "utf8");
const picker = readFileSync("components/client/quotes/QuoteTemplatesPicker.tsx", "utf8");
const saveButton = readFileSync(
  "components/client/quotes/SaveQuoteTemplateButton.tsx",
  "utf8",
);
const newPage = readFileSync("app/(client)/quotes/new/page.tsx", "utf8");
const form = readFileSync("components/client/quotes/QuoteForm.tsx", "utf8");

const sample = {
  id: "t1",
  name: "Five page site",
  lines: [
    { description: "Design", quantity: 1, unitPriceCents: 50000 },
    { description: "Build", quantity: 1.5, unitPriceCents: 100000 },
  ],
  createdAt: "2026-12-28T10:00:00Z",
};

test("a template keeps lines only, and a bad stored row is dropped", () => {
  assert.deepEqual(parseQuoteTemplates([sample]), [sample]);
  assert.deepEqual(parseQuoteTemplates({ nope: true }), []);
  assert.deepEqual(
    parseQuoteTemplates([{ ...sample, lines: [] }]),
    [],
    "a template with no lines is not usable",
  );
  // No customer, number or date lives on a template.
  assert.deepEqual(Object.keys(sample).sort(), ["createdAt", "id", "lines", "name"]);
  assert.equal("customer" in sample, false);

  assert.equal(templateNameProblem("Five page site"), null);
  assert.equal(templateNameProblem("  "), QUOTE_TEMPLATE_COPY.nameMissing);
  assert.equal(
    templateNameProblem("a".repeat(QUOTE_TEMPLATE_LIMITS.nameMax + 1)),
    QUOTE_TEMPLATE_COPY.nameTooLong,
  );
  assert.equal(priceFromCents(50000), "500.00");
  assert.equal(priceFromCents(0), "0.00");

  const seed = templateSeed(sample);
  assert.equal(seed.title, "Five page site");
  assert.deepEqual(seed.lines, [
    { description: "Design", quantity: "1", price: "500.00" },
    { description: "Build", quantity: "1.5", price: "1000.00" },
  ]);
});

test("templates ride the existing module config, with no new table", () => {
  const config = readFileSync("lib/db/module-config.ts", "utf8");
  assert.ok(config.includes('CORE_MODULE_ID = "core_crm"'));
  assert.ok(config.includes('from("tenant_modules")'));
  assert.ok(config.includes('.eq("tenant_id", tenantId)'));
  assert.ok(config.includes("config: next"));
  assert.ok(store.includes('const CONFIG_KEY = "quoteTemplates"'));
  assert.ok(store.includes("writeModuleConfig(admin, tenantId, CONFIG_KEY, templates)"));
  assert.equal(store.includes("create table"), false);
});

test("a quote saves its lines as a template, without the person or the number", () => {
  assert.equal(QUOTE_TEMPLATE_COPY.save, "Save as a template");
  assert.ok(detail.includes("<SaveQuoteTemplateButton quoteId={data.id} defaultName={data.title} />"));
  assert.ok(detail.includes("canWrite ? ("));
  assert.ok(saveButton.includes("saveQuoteTemplateAction(quoteId, name.trim())"));
  assert.ok(saveButton.includes("defaultName"));

  // The action copies the lines from the quote read, and nothing else.
  const fn = actions.slice(actions.indexOf("saveQuoteTemplateAction"));
  const body = fn.slice(0, fn.indexOf("export async function removeQuoteTemplateAction"));
  assert.ok(body.includes("getQuote(supabase, tenantId, quoteId, today)"));
  assert.ok(body.includes("description: line.description"));
  assert.ok(body.includes("unitPriceCents: line.unitPriceCents"));
  assert.equal(body.includes("contactId:"), false);
  assert.equal(body.includes("number:"), false);
  assert.equal(body.includes("validUntil"), false);
});

test("a new quote starts from a template with the person left open", () => {
  assert.equal(QUOTE_TEMPLATE_COPY.newFrom, "New from a template");
  assert.ok(list.includes("<QuoteTemplatesPicker templates={templates?.ok ? templates.data : []} />"));
  assert.ok(picker.includes("router.push(`/quotes/new?template=${template.id}`)"));
  assert.ok(picker.includes("removeQuoteTemplateAction(removing.id)"));
  // The confirm names the template.
  assert.ok(picker.includes("QUOTE_TEMPLATE_COPY.removeTitle(removing.name)"));

  assert.ok(newPage.includes("template: z.uuid().optional()"));
  assert.ok(newPage.includes("listQuoteTemplates(supabase, tenant.id)"));
  assert.ok(newPage.includes("templateSeed(template)"));
  assert.ok(newPage.includes("{ ...templateValues, person: null }"));
  // The same form and save path, with the lines filled.
  assert.ok(newPage.includes("<QuoteForm"));
  assert.ok(form.includes("const seeded = (seed?.lines ?? [])"));
  assert.equal(form.includes("createQuoteLine"), false);
});
