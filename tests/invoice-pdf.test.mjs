import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

mock.module("server-only", () => ({}));

const {
  buildInvoicePdf,
  invoicePdfFacts,
  invoicePdfFilename,
  loadInvoiceLogo,
  INVOICE_PDF_RADIUS,
  PDF_ATTACHMENT_TYPE,
} = await import("@/lib/invoice-pdf");

/**
 * The invoice PDF: real saved amounts, the house font and radius, an optional
 * logo, and honest pagination for long rows and long invoices.
 */

const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

function source(overrides = {}) {
  return {
    number: "INV-0042",
    customerName: "Quinn Buyer",
    companyName: "Buyer Co",
    issueDate: "2026-12-15",
    dueDate: "2026-12-29",
    currency: "USD",
    note: "Parts arrive on Monday.",
    state: "sent",
    totalCents: 20000,
    paidCents: 5000,
    owedCents: 15000,
    lines: [
      {
        id: "line-1",
        description: "Brake pads",
        quantity: 2,
        unitPriceCents: 2500,
        position: 1,
        lineTotalCents: 5000,
      },
      {
        id: "line-2",
        description: "Labour",
        quantity: 1.5,
        unitPriceCents: 10000,
        position: 2,
        lineTotalCents: 15000,
      },
    ],
    ...overrides,
  };
}

function brand(overrides = {}) {
  return {
    businessName: "Ana's Web Studio",
    logoUrl: null,
    theme: "forest",
    mode: "light",
    ...overrides,
  };
}

function pdfText(bytes) {
  const dir = mkdtempSync(path.join(tmpdir(), "invoice-pdf-"));
  const file = path.join(dir, "invoice.pdf");
  try {
    writeFileSync(file, bytes);
    const result = spawnSync("pdftotext", ["-layout", file, "-"], { encoding: "utf8" });
    assert.equal(result.error, undefined, "pdftotext is needed to read the generated PDF");
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function pageCount(bytes) {
  return (bytes.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? []).length;
}

test("the PDF filename names the invoice and the customer, not invoice.pdf", () => {
  assert.equal(invoicePdfFilename("INV-0042", "Quinn Buyer"), "INV-0042-Quinn-Buyer.pdf");
  assert.equal(invoicePdfFilename("INV/0042", "A/B"), "INV-0042-A-B.pdf");
  assert.equal(invoicePdfFilename("INV-0042", null), "INV-0042-customer.pdf");
  assert.match(invoicePdfFilename("INV-0042", "Quinn Buyer"), /\.pdf$/);
});

test("the PDF is drawn with the saved amounts, dates, names and SF UI Text", async () => {
  assert.equal(INVOICE_PDF_RADIUS, 4, "the PDF uses the app's one corner radius");
  assert.equal(PDF_ATTACHMENT_TYPE, "application/pdf");

  const facts = invoicePdfFacts(source(), brand());
  assert.equal(facts.totalWords, "$200.00");
  assert.equal(facts.paidWords, "$50.00");
  assert.equal(facts.owedWords, "$150.00");

  const bytes = await buildInvoicePdf(facts);
  assert.equal(bytes.subarray(0, 5).toString("latin1"), "%PDF-");
  assert.match(bytes.toString("latin1"), /SFUIText/, "the PDF embeds the app font family");

  const text = pdfText(bytes);
  assert.match(text, /Ana's Web Studio/);
  assert.match(text, /INV-0042/);
  assert.match(text, /Quinn Buyer/);
  assert.match(text, /Buyer Co/);
  assert.match(text, /Dec 15, 2026/);
  assert.match(text, /Dec 29, 2026/);
  assert.match(text, /Brake pads/);
  assert.match(text, /\$25\.00/);
  assert.match(text, /\$50\.00/);
  assert.match(text, /Labour/);
  assert.match(text, /1\.5/);
  assert.match(text, /\$100\.00/);
  assert.match(text, /\$150\.00/);
  assert.match(text, /Total/);
  assert.match(text, /\$200\.00/);
  assert.match(text, /Paid/);
  assert.match(text, /Still owed/);
  assert.match(text, /Parts arrive on Monday\./);
  assert.match(text, /This is what you were billed\./);
  assert.equal(pageCount(bytes), 1, "a normal invoice stays on one page");
});

test("the business theme colours reach the PDF", async () => {
  const dark = await buildInvoicePdf(invoicePdfFacts(source(), brand({ theme: "charcoal", mode: "dark" })));
  const light = await buildInvoicePdf(invoicePdfFacts(source(), brand({ theme: "forest", mode: "light" })));
  assert.equal(dark.equals(light), false, "a different theme palette draws different bytes");
  assert.match(pdfText(dark), /\$200\.00/);
  assert.match(pdfText(light), /\$200\.00/);
});

test("no logo is fine and a real PNG logo is drawn without breaking the page", async () => {
  const withoutLogo = await buildInvoicePdf(invoicePdfFacts(source(), brand()));
  const logo = await loadInvoiceLogo(`data:image/png;base64,${PNG_1X1}`);
  assert.ok(logo && logo.byteLength > 0);
  const withLogo = await buildInvoicePdf(invoicePdfFacts(source(), brand(), logo));
  assert.equal(withoutLogo.subarray(0, 5).toString("latin1"), "%PDF-");
  assert.equal(withLogo.subarray(0, 5).toString("latin1"), "%PDF-");
  assert.equal(pageCount(withLogo), 1);
  assert.match(pdfText(withLogo), /Ana's Web Studio/);
  assert.equal(withLogo.equals(withoutLogo), false, "the logo bytes are in the document");

  assert.equal(await loadInvoiceLogo(null), null);
  assert.equal(await loadInvoiceLogo("not a url"), null);
  assert.equal(
    await loadInvoiceLogo("https://example.test/logo.png", async () =>
      new Response("<html>not an image</html>", { headers: { "content-type": "text/html" } }),
    ),
    null,
    "a non-image response is treated as no logo",
  );
});

test("a long invoice adds pages and keeps every line and the last amount", async () => {
  const lines = Array.from({ length: 120 }, (_, index) => ({
    id: `line-${index + 1}`,
    description: `Item ${String(index + 1).padStart(3, "0")} — ${"long description ".repeat(3).trim()}`,
    quantity: 1,
    unitPriceCents: 1234,
    position: index + 1,
    lineTotalCents: 1234,
  }));
  const totalCents = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  const facts = invoicePdfFacts(
    source({ lines, totalCents, paidCents: 0, owedCents: totalCents, note: null }),
    brand(),
  );
  const bytes = await buildInvoicePdf(facts);
  const pages = pageCount(bytes);
  assert.ok(pages > 1, `a 120-line invoice must add pages, got ${pages}`);
  assert.ok(pages < 120, "it adds only the pages it needs");

  const text = pdfText(bytes);
  const compact = text.replace(/\s+/g, "");
  for (const marker of ["Item001", "Item060", "Item120"]) {
    assert.ok(compact.includes(marker), `${marker} is not clipped`);
  }
  assert.match(text, /\$12\.34/);
  assert.match(text, /\$1,480\.80/);
  assert.match(text, /Page 1 of \d+/);
  assert.match(text, new RegExp(`Page ${pages} of ${pages}`));
});

test("a single item longer than a page continues on the next page instead of clipping", async () => {
  const token = "X".repeat(3200);
  const line = {
    id: "line-huge",
    description: `StartMarker ${token} FinishMarker`,
    quantity: 1,
    unitPriceCents: 4200,
    position: 1,
    lineTotalCents: 4200,
  };
  const facts = invoicePdfFacts(
    source({
      lines: [line],
      totalCents: 4200,
      paidCents: 0,
      owedCents: 4200,
      note: null,
    }),
    brand(),
  );
  const bytes = await buildInvoicePdf(facts);
  assert.ok(pageCount(bytes) > 1, "a row longer than a page must add a page");
  const compact = pdfText(bytes).replace(/\s+/g, "");
  assert.ok(compact.includes("StartMarker"), "the start of the row is drawn");
  assert.ok(compact.includes("FinishMarker"), "the end of the row is drawn");
  assert.equal(
    (pdfText(bytes).match(/X/g) ?? []).length,
    token.length,
    "every character of the unbroken word is drawn, not clipped",
  );
  assert.ok(compact.includes("$42.00"), "the line amount is drawn");
});
