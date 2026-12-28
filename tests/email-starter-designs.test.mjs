import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

const {
  EMAIL_BLOCK_TYPES,
  MERGE_TAGS,
  buildEmailTemplate,
  emailTemplateDraftSchema,
  isSafeButtonUrl,
  mergeValues,
  missingMergeFields,
  newEmailTemplateDraft,
  unknownMergeTags,
} = await import("@/lib/email-templates");
const {
  EMAIL_STARTER_DESIGNS,
  EMAIL_STARTER_DESIGNS_COPY,
  applyEmailStarterDesign,
  starterDesignNeedsConfirm,
} = await import("@/lib/email-starter-designs");
const { StarterDesigns } = await import("@/components/client/email-templates/StarterDesigns");

const business = {
  name: "Northline Studio",
  phone: "+1 555 0100",
  email: "hello@example.com",
  bookingLink: "https://example.com/book",
  logoUrl: "https://example.com/logo.png",
};
const customer = { name: "Maria Santos", email: "maria@example.com" };

function blockTexts(blocks) {
  const texts = [];
  for (const block of blocks) {
    if (block.type === "heading" || block.type === "text" || block.type === "footer") {
      texts.push(block.text);
    } else if (block.type === "button") {
      texts.push(block.label, block.url);
    } else if (block.type === "image") {
      texts.push(block.alt, block.link);
    }
  }
  return texts;
}

test("the builder offers five starter designs with short names and one plain line each", () => {
  assert.deepEqual(
    EMAIL_STARTER_DESIGNS.map((design) => design.name),
    [
      "Simple invoice",
      "Friendly reminder",
      "Invoice receipt",
      "Quote follow up",
      "Plain receipt",
    ],
  );
  assert.deepEqual(
    EMAIL_STARTER_DESIGNS.map((design) => design.id),
    [
      "simple-invoice",
      "friendly-reminder",
      "invoice-receipt",
      "quote-follow-up",
      "plain-receipt",
    ],
  );
  for (const design of EMAIL_STARTER_DESIGNS) {
    assert.ok(design.when.trim().length > 10, `${design.name} explains when to use it`);
    assert.equal(design.when.includes("\n"), false, `${design.name} when line is one line`);
    assert.equal(design.when.includes("—"), false, `${design.name} has no em dash`);
  }
  assert.equal(EMAIL_STARTER_DESIGNS_COPY.title, "Starter designs");
  assert.equal(EMAIL_STARTER_DESIGNS_COPY.use, "Use design");
});

test("each design uses existing blocks, known merge fields, and a link merge field for each button", () => {
  const expectedFields = {
    "simple-invoice": [
      "{{customer.name}}",
      "{{invoice.number}}",
      "{{invoice.amount}}",
      "{{invoice.link}}",
    ],
    "friendly-reminder": [
      "{{customer.name}}",
      "{{invoice.number}}",
      "{{invoice.amount}}",
      "{{invoice.link}}",
    ],
    "invoice-receipt": [
      "{{customer.name}}",
      "{{invoice.number}}",
      "{{invoice.amount}}",
      "{{payment.date}}",
    ],
    "quote-follow-up": [
      "{{customer.name}}",
      "{{quote.number}}",
      "{{quote.amount}}",
      "{{quote.link}}",
    ],
    "plain-receipt": ["{{customer.name}}", "{{payment.amount}}", "{{payment.date}}"],
  };
  const knownTags = new Set(MERGE_TAGS.map((tag) => tag.tag));

  for (const design of EMAIL_STARTER_DESIGNS) {
    assert.ok(
      design.blocks.every((block) => EMAIL_BLOCK_TYPES.includes(block.type)),
      `${design.name} uses only existing block types`,
    );
    const texts = blockTexts(design.blocks).join("\n");
    for (const field of expectedFields[design.id]) {
      assert.ok(texts.includes(field), `${design.name} uses ${field}`);
    }
    const tags = [...texts.matchAll(/\{\{\s*([a-z][a-z0-9_.]*)\s*\}\}/g)].map((match) => match[1]);
    assert.ok(tags.length >= expectedFields[design.id].length);
    const draft = {
      ...newEmailTemplateDraft("#60a5fa"),
      name: design.name,
      subject: "A message from {{business.name}}",
      blocks: design.blocks,
    };
    assert.deepEqual(unknownMergeTags(draft), [], `${design.name} uses known tags only`);
    assert.deepEqual(
      missingMergeFields(draft, mergeValues(business, customer)),
      [],
      `${design.name} preview values fill every field`,
    );
    const parsed = emailTemplateDraftSchema.safeParse(draft);
    assert.equal(parsed.success, true, `${design.name}: ${JSON.stringify(parsed.error?.issues)}`);

    const buttons = design.blocks.filter((block) => block.type === "button");
    if (design.id !== "plain-receipt" && design.id !== "invoice-receipt") {
      assert.ok(buttons.length > 0, `${design.name} has a button`);
    }
    for (const button of buttons) {
      assert.match(button.url, /^\{\{[a-z][a-z0-9_.]*\}\}$/, "button uses a link merge field");
      assert.ok(knownTags.has(button.url), `${button.url} is a listed merge field`);
      assert.equal(button.url.startsWith("http"), false, "button has no made-up URL");
      assert.equal(isSafeButtonUrl(button.url), true);
    }

    const built = buildEmailTemplate(draft, business, customer);
    assert.equal(built.text.includes("{{"), false, `${design.name} fills its fields in a send`);
    assert.equal(built.mjml.includes("{{"), false, `${design.name} has no raw tag in HTML`);
  }
});

test("a design replaces an empty draft's blocks and leaves name, kind and subject alone", () => {
  const base = {
    ...newEmailTemplateDraft("#60a5fa"),
    name: "My invoice email",
    kind: "invoice",
    subject: "Invoice {{invoice.number}} from {{business.name}}",
    blocks: [],
  };
  assert.equal(starterDesignNeedsConfirm([]), false, "an empty draft needs no confirm");
  assert.equal(starterDesignNeedsConfirm(newEmailTemplateDraft("#60a5fa").blocks), true);

  const design = EMAIL_STARTER_DESIGNS.find((entry) => entry.id === "simple-invoice");
  assert.ok(design);
  const applied = applyEmailStarterDesign(base, design);
  assert.deepEqual(applied.blocks, design.blocks);
  assert.notEqual(applied.blocks, design.blocks, "the draft gets its own block objects");
  assert.equal(applied.name, "My invoice email");
  assert.equal(applied.kind, "invoice");
  assert.equal(applied.subject, "Invoice {{invoice.number}} from {{business.name}}");
  assert.equal(applied.accentColor, "#60a5fa");
  assert.equal(applied.font, "sans");
});

test("the starter designs card shows plain div previews, names, when lines and 44 px presses", () => {
  const html = renderToStaticMarkup(
    createElement(StarterDesigns, {
      designs: EMAIL_STARTER_DESIGNS,
      onUse: () => {},
    }),
  );
  assert.match(html, /Starter designs/);
  assert.match(html, new RegExp(EMAIL_STARTER_DESIGNS_COPY.description.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  for (const design of EMAIL_STARTER_DESIGNS) {
    assert.ok(html.includes(design.name), `card shows ${design.name}`);
    assert.ok(html.includes(design.when), `card shows the when line for ${design.name}`);
    assert.ok(
      html.includes(`aria-label="${EMAIL_STARTER_DESIGNS_COPY.use} ${design.name}"`),
      `card has a clear press for ${design.name}`,
    );
  }
  assert.equal((html.match(/role="img"/g) ?? []).length, 5, "one preview for each design");
  assert.equal((html.match(/data-starter-block=/g) ?? []).length >= 16, true);
  assert.match(html, /rounded-control/);
  assert.match(html, /min-h-11/);
  assert.equal(html.includes("<iframe"), false, "no iframe per design");
  const source = readFileSync("components/client/email-templates/StarterDesigns.tsx", "utf8");
  assert.equal(source.includes("<iframe"), false);
});

test("the editor puts starter designs above Blocks and confirms before replacing blocks", () => {
  const workspace = readFileSync("components/client/EmailTemplatesWorkspace.tsx", "utf8");
  const designsAt = workspace.indexOf("<StarterDesigns");
  const paletteAt = workspace.indexOf('title="Blocks"');
  assert.ok(designsAt >= 0, "the editor shows StarterDesigns");
  assert.ok(designsAt < paletteAt, "Starter designs sit above the block palette");
  assert.match(workspace, /applyEmailStarterDesign\(current, design\)/);
  assert.match(workspace, /if \(starterDesignNeedsConfirm\(draft\.blocks\)\)/);
  assert.match(workspace, /setPendingDesign\(design\)/);
  assert.match(workspace, /open=\{pendingDesign !== null\}/);
  assert.match(workspace, /title="Replace the blocks\?"/);
  assert.match(workspace, /confirmLabel="Replace blocks"/);
  assert.match(workspace, /if \(pendingDesign\) applyDesign\(pendingDesign\)/);
  assert.match(workspace, /Your template name, kind and subject stay as they are\./);
  assert.match(workspace, /Your saved template stays as it is until you press Save template\./);
  assert.equal(workspace.includes("EMAIL_STARTER_DESIGNS.map"), false, "design cards render in StarterDesigns");
});
