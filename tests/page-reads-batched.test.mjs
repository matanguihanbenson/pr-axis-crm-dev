import { beforeEach, mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("invoices waits on one batch, not three reads in a row", () => {
  const source = page("app/(client)/invoices/page.tsx");
  for (const reader of [
    "listCustomerInvoices",
    "readContactFilterName",
    "getCustomerInvoiceSummary",
    "getCustomerInvoiceReminderMode",
    "readPlanLimitLine",
  ]) {
    assert.ok(source.includes(`${reader}(`), `${reader} is still read`);
    assert.ok(!source.includes(`await ${reader}(`), `${reader} is not awaited on its own`);
  }
  const batch = source.slice(source.indexOf("await Promise.all(["), source.indexOf("]);", source.indexOf("await Promise.all([")));
  assert.ok(batch.includes("getCustomerInvoiceSummary"), "summary is in the batch");
  assert.ok(batch.includes("getCustomerInvoiceReminderMode"), "reminder mode is in the batch");
});

test("settings, visits and pipeline do not await one read before the others", () => {
  const settings = page("app/(client)/settings/page.tsx");
  assert.ok(!settings.includes("await readBookingLink("), "booking link joins the batch");

  const visits = page("app/(client)/visits/page.tsx");
  assert.ok(!visits.includes("await getEnabledModuleIds("), "module flags join the batch");
  assert.ok(visits.includes("enabledModules = await Promise.all") || visits.includes("enabledModules] ="), "flags share the batch");

  const pipeline = page("app/(client)/pipeline/page.tsx");
  assert.ok(!pipeline.includes("await listFieldDefs("), "deal fields join the first batch");
});

test("no client page waits on a read inside a loop", () => {
  for (const file of [
    "app/(client)/contacts/page.tsx",
    "app/(client)/companies/page.tsx",
    "app/(client)/follow-ups/page.tsx",
    "app/(client)/invoices/page.tsx",
    "app/(client)/quotes/page.tsx",
    "app/(client)/pipeline/page.tsx",
    "app/(client)/visits/page.tsx",
    "app/(client)/settings/page.tsx",
  ]) {
    const source = page(file);
    const loop = /for\s*\([^)]*\)\s*\{[^}]*await\s/m.exec(source);
    assert.equal(loop, null, `${file} has no awaited read inside a for loop`);
  }
});

test("the price list reads every key in one statement and once per render", async () => {
  let reads = 0;
  mock.module("server-only", () => ({}));
  mock.module("@/lib/supabase/admin", () => ({
    getAdminSupabase: () => ({
      from: () => {
        const chain = {
          select: () => chain,
          in: () => chain,
          returns: () => chain,
          then: (resolve) => {
            reads += 1;
            resolve({ data: [], error: null });
          },
        };
        return chain;
      },
    }),
  }));
  const { clearSettingsCache } = await import("../lib/cache/settings.ts");
  const { readPaymentCatalog } = await import("../lib/payments/prices.ts");

  clearSettingsCache();
  reads = 0;
  await readPaymentCatalog();
  await readPaymentCatalog();
  assert.equal(reads, 1, "one query for all keys, cached for the next render");
});
