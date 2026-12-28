import { mock, test } from "bun:test";
import assert from "node:assert/strict";

mock.module("server-only", () => ({}));

const { TAX_PACK, taxPackCategoryLines, taxPackFilename, taxPackLines } = await import("@/lib/tax-pack");
const { taxPackFacts, buildTaxPackPdfForBusiness } = await import("@/lib/invoice-pdf");

const blocks = [
  { currency: "PHP", inCents: 12000000, refundedCents: 800000, outCents: 3000000, keptCents: 9000000 },
  { currency: "USD", inCents: 50000, refundedCents: 0, outCents: 0, keptCents: 50000 },
];

test("four parts, one line per currency, and the tax set-aside with its rate", () => {
  const lines = taxPackLines({
    yearLabel: "2026",
    blocks,
    taxPercent: 12,
    taxSetAsideCents: 1440000,
    taxReceivedCents: 12000000,
    currency: "PHP",
  });
  const labels = lines.map((line) => line.label);
  assert.deepEqual(labels, [
    "Money in from clients · PHP",
    "Money in from clients · USD",
    "Money refunded · PHP",
    "Money refunded · USD",
    "What you spent · PHP",
    "What you spent · USD",
    "What you kept · PHP",
    "What you kept · USD",
    "Set aside for tax at 12%",
  ]);
  const values = Object.fromEntries(lines.map((line) => [line.label, line.value]));
  assert.equal(values["Money in from clients · PHP"], "₱120,000.00");
  assert.equal(values["Money refunded · PHP"], "₱8,000.00");
  assert.equal(values["What you kept · PHP"], "₱90,000.00");
  assert.equal(values["What you kept · USD"], "$500.00", "two currencies stay apart");
  assert.equal(values["Set aside for tax at 12%"], "₱14,400.00");
});

test("an empty year keeps every part and says so", () => {
  const lines = taxPackLines({
    yearLabel: "2026",
    blocks: [],
    taxPercent: null,
    taxSetAsideCents: null,
    taxReceivedCents: 0,
    currency: "PHP",
  });
  const values = Object.fromEntries(lines.map((line) => [line.label, line.value]));
  assert.equal(values["Money in from clients"], "No money received in 2026.");
  assert.equal(values["Money refunded"], "No money refunded in 2026.");
  assert.equal(values["What you spent"], "No money spent in 2026.");
  assert.equal(values["What you kept"], "₱0.00");
  assert.equal(values["Set aside for tax"], TAX_PACK.taxNone);
});

test("spending is listed by category, per currency, with the name when empty", () => {
  const list = taxPackCategoryLines(
    [
      {
        currency: "PHP",
        rows: [
          { label: "Tools", amountCents: 2000000 },
          { label: "Hosting", amountCents: 1000000 },
        ],
        otherCurrencies: [],
      },
    ],
    "2026",
  );
  assert.deepEqual(list, [
    { label: "Tools · PHP", value: "₱20,000.00" },
    { label: "Hosting · PHP", value: "₱10,000.00" },
  ]);
  assert.deepEqual(taxPackCategoryLines([], "2026"), [
    { label: TAX_PACK.categories, value: "No money spent in 2026." },
  ]);
});

test("the file name carries the business name and the year", () => {
  assert.equal(taxPackFilename("Ana Studio", "2026"), "ana-studio-tax-pack-2026.pdf");
});

test("the tax pack draws as one PDF", async () => {
  const facts = {
    businessName: "Ana Studio",
    yearLabel: "2026",
    title: TAX_PACK.title,
    periodLabel: "2026",
    lines: taxPackLines({
      yearLabel: "2026",
      blocks,
      taxPercent: 12,
      taxSetAsideCents: 1440000,
      taxReceivedCents: 12000000,
      currency: "PHP",
    }),
    listHeading: TAX_PACK.categories,
    list: taxPackCategoryLines([], "2026"),
    footer: "Ana Studio · Made on Dec 28, 2026",
    infoTitle: "2026",
  };
  const bytes = await buildTaxPackPdfForBusiness(facts, { logo_url: null, theme: null, mode: null });
  assert.ok(bytes.byteLength > 1000, "a real PDF came out");
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
});
