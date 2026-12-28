import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  parseTaxPercent,
  storedTaxPercent,
  TAX_SET_ASIDE_COPY,
  TAX_SET_ASIDE_DAYS,
  TAX_SET_ASIDE_KEY,
  taxSetAsideCents,
} from "../lib/tax-set-aside.ts";

test("the tax share is a whole number of percent, and empty means none", () => {
  assert.equal(parseTaxPercent(""), null);
  assert.equal(parseTaxPercent("   "), null);
  assert.equal(parseTaxPercent("12"), 12);
  assert.equal(parseTaxPercent("12%"), 12);
  assert.equal(parseTaxPercent("100"), 100);
  assert.equal(parseTaxPercent("0"), null);
  assert.equal(parseTaxPercent("-12"), null);
  assert.equal(parseTaxPercent("12.5"), null);
  assert.equal(parseTaxPercent("abc"), null);
  assert.equal(parseTaxPercent("101"), null);
  assert.equal(storedTaxPercent(12), 12);
  assert.equal(storedTaxPercent("9"), 9);
  assert.equal(storedTaxPercent(null), null);
  assert.equal(storedTaxPercent(12.5), null);
  assert.equal(TAX_SET_ASIDE_COPY.invalid, "Type the tax share as a percentage, like 12.");
  assert.equal(
    TAX_SET_ASIDE_COPY.hint,
    "A whole number of percent. Leave it empty to show nothing on Reports.",
  );
});

test("the set-aside amount is the share of the money that came in", () => {
  assert.equal(taxSetAsideCents(420000, 12), 50400);
  assert.equal(taxSetAsideCents(1000, 33), 330);
  assert.equal(taxSetAsideCents(0, 12), 0);
  assert.equal(
    TAX_SET_ASIDE_COPY.line("$4,200.00", "$504.00", 12),
    "$4,200.00 received, $504.00 to put aside at 12%.",
  );
  assert.equal(TAX_SET_ASIDE_COPY.empty, "No money received in the last 90 days.");
  assert.equal(TAX_SET_ASIDE_DAYS, 90);
  assert.ok(TAX_SET_ASIDE_COPY.guide.includes("not tax advice"));
});

test("the share lives in the core_crm module config row, like quote templates", () => {
  const config = readFileSync("lib/db/module-config.ts", "utf8");
  assert.ok(config.includes('CORE_MODULE_ID = "core_crm"'));
  assert.ok(config.includes('.from("tenant_modules")'));
  assert.ok(config.includes("update({ config: next })"));

  const reader = readFileSync("lib/db/tax-set-aside.ts", "utf8");
  assert.ok(reader.includes("readModuleConfig"));
  assert.ok(reader.includes("TAX_SET_ASIDE_KEY"));
  assert.equal(TAX_SET_ASIDE_KEY, "taxSharePercent");
  // One bounded read over the payments for the 90 day window, and one for the
  // quarters of the year; neither loops over rows with a query.
  assert.equal(reader.split('from("customer_invoice_payments")').length - 1, 2);
  assert.ok(reader.includes('.gte("paid_on", window.from)'));
  assert.ok(reader.includes('.lte("paid_on", window.to)'));

  const quoteTemplates = readFileSync("lib/db/quote-templates.ts", "utf8");
  assert.ok(quoteTemplates.includes("readModuleConfig"));
  assert.ok(quoteTemplates.includes("writeModuleConfig"));
});

test("the form saves the share through its own save path", () => {
  const form = readFileSync("components/client/TenantSettingsForm.tsx", "utf8");
  assert.ok(form.includes('name="taxPercent"'));
  assert.ok(form.includes("TAX_SET_ASIDE_COPY.label"));
  assert.ok(form.includes("TAX_SET_ASIDE_COPY.hint"));
  assert.ok(form.includes("useOptimisticSave<"));
  assert.ok(form.includes("updateSettingsAction(EMPTY_SETTINGS_STATE, formData)"));

  const action = readFileSync("app/(client)/settings/actions.ts", "utf8");
  assert.ok(action.includes('formData.get("taxPercent")'));
  assert.ok(action.includes("TAX_SET_ASIDE_COPY.invalid"));
  assert.ok(action.includes("writeModuleConfig("));
  assert.ok(action.includes("TAX_SET_ASIDE_KEY"));

  const page = readFileSync("app/(client)/settings/page.tsx", "utf8");
  assert.ok(page.includes("readTaxPercent(supabase, tenant.id)"));
  assert.ok(page.includes("taxPercent={taxPercent.ok ? taxPercent.data : null}"));
});

test("the Reports block shows only when a share is set", () => {
  const page = readFileSync("app/(client)/reports/page.tsx", "utf8");
  assert.ok(page.includes("readTaxPercent(supabase, tenant.id)"));
  assert.ok(page.includes("readReceivedCents(supabase, tenant.id, taxWindow)"));
  assert.ok(page.includes("taxPercent !== null && taxReceivedResult?.ok"));
  assert.ok(page.includes("<TaxSetAsideCard"));

  const card = readFileSync("components/client/reports/TaxSetAsideCard.tsx", "utf8");
  assert.ok(card.includes("invoiceMoneyWords"));
  assert.ok(card.includes("TAX_SET_ASIDE_COPY.line"));
  assert.ok(card.includes("TAX_SET_ASIDE_COPY.empty"));
  assert.ok(card.includes("taxSetAsideCents"));
});
