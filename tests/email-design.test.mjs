import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("server-only", () => ({}));

const {
  EMAIL_COLOR_SETTINGS,
  EMAIL_DESIGN_COPY,
  EMAIL_DESIGN_DEFAULTS,
  EMAIL_DESIGN_SWATCHES,
  EMAIL_FONTS,
  EMAIL_WIDTHS,
  buildEmailTemplate,
  defaultEmailDesign,
  emailTemplateDraftSchema,
  emailTextTooClose,
  newEmailTemplateDraft,
} = await import("@/lib/email-templates");
const { renderEmailTemplate } = await import("@/lib/mail/email-template-render");
const { DesignPanel } = await import("@/components/client/email-templates/DesignPanel");

const business = {
  name: "Northline Studio",
  phone: "",
  email: "",
  bookingLink: "",
  logoUrl: null,
};
const customer = { name: "Maria", email: "maria@example.com" };

const BLOCKS = [
  { type: "logo" },
  { type: "heading", text: "Hello {{customer.name}}" },
  { type: "text", text: "Body line" },
  { type: "button", label: "Open", url: "https://example.com" },
  { type: "divider" },
  { type: "footer", text: "Bye" },
];

const DEFAULT_MJML =
  '<mjml><mj-head><mj-attributes><mj-all font-family="-apple-system, BlinkMacSystemFont, &#39;Segoe UI&#39;, Roboto, Helvetica, Arial, sans-serif" /></mj-attributes></mj-head><mj-body background-color="#F4F5F6" width="600px"><mj-section background-color="#FFFFFF" padding="32px 32px 24px 32px"><mj-column><mj-text font-size="18px" font-weight="700" color="#17191D" padding="0 0 16px 0">Northline Studio</mj-text><mj-text font-size="24px" font-weight="700" line-height="1.3" color="#17191D" padding="0 0 12px 0">Hello Maria</mj-text><mj-text font-size="15px" line-height="1.6" color="#17191D" padding="0 0 12px 0">Body line</mj-text><mj-button href="https://example.com" background-color="#60a5fa" color="#FFFFFF" border-radius="4px" font-size="15px" font-weight="600" inner-padding="12px 20px" padding="8px 0 16px 0">Open</mj-button><mj-divider border-color="#E5E7EB" padding="8px 0 16px 0" /><mj-text font-size="12px" line-height="1.5" color="#5B5F66" align="center" padding="16px 0 0 0">Bye</mj-text></mj-column></mj-section></mj-body></mjml>';

function draft(overrides = {}) {
  return {
    ...newEmailTemplateDraft("#60a5fa"),
    name: "Default",
    subject: "Hello {{customer.name}}",
    blocks: BLOCKS.map((block) => ({ ...block })),
    ...overrides,
  };
}

test("default design values match the old markup exactly and old saved drafts stay identical", () => {
  const fresh = newEmailTemplateDraft("#60a5fa");
  assert.equal(fresh.pageBackground, "#F4F5F6");
  assert.equal(fresh.contentBackground, "#FFFFFF");
  assert.equal(fresh.textColor, "#17191D");
  assert.equal(fresh.accentColor, "#60a5fa");
  assert.equal(fresh.font, "sans");
  assert.equal(fresh.width, "narrow");
  assert.equal(EMAIL_DESIGN_DEFAULTS.pageBackground, "#F4F5F6");
  assert.equal(EMAIL_DESIGN_DEFAULTS.contentBackground, "#FFFFFF");
  assert.equal(EMAIL_DESIGN_DEFAULTS.textColor, "#17191D");

  const freshBuilt = buildEmailTemplate(draft(), business, customer);
  assert.equal(freshBuilt.mjml, DEFAULT_MJML);
  assert.equal(freshBuilt.subject, "Hello Maria");
  assert.equal(freshBuilt.text, "Northline Studio\n\nHello Maria\n\nBody line\n\nOpen: https://example.com\n\n---\n\nBye");

  const legacyDraft = {
    name: "Default",
    kind: "general",
    subject: "Hello {{customer.name}}",
    blocks: BLOCKS.map((block) => ({ ...block })),
    accentColor: "#60a5fa",
    font: "sans",
  };
  const legacyBuilt = buildEmailTemplate(legacyDraft, business, customer);
  assert.equal(legacyBuilt.mjml, DEFAULT_MJML, "an old saved template renders the same email");
  assert.equal(legacyBuilt.text, freshBuilt.text);
});

test("each Design setting reaches the live preview render and the sent HTML", async () => {
  const custom = draft({
    pageBackground: "#101820",
    contentBackground: "#222222",
    textColor: "#F8FAFC",
    accentColor: "#22c55e",
    font: "rounded",
    width: "wide",
  });
  const built = buildEmailTemplate(custom, business, customer);
  assert.ok(built.mjml.includes('background-color="#101820"'));
  assert.ok(built.mjml.includes('width="640px"'));
  assert.ok(built.mjml.includes('background-color="#222222"'));
  assert.ok(built.mjml.includes('color="#F8FAFC"'));
  assert.ok(built.mjml.includes('background-color="#22c55e"'));
  assert.ok(built.mjml.includes("Arial Rounded MT Bold"));
  assert.equal(built.mjml.includes('width="600px"'), false);

  const rendered = await renderEmailTemplate(custom, business, customer);
  for (const value of ["#101820", "#222222", "#F8FAFC", "#22c55e", "Arial Rounded", "640px"]) {
    assert.ok(
      rendered.html.toLowerCase().includes(value.toLowerCase()),
      `the rendered HTML carries ${value}`,
    );
  }

  for (const [key, value, expected] of [
    ["pageBackground", "#111111", 'background-color="#111111"'],
    ["contentBackground", "#EEEEEE", 'background-color="#EEEEEE"'],
    ["textColor", "#123456", 'color="#123456"'],
    ["accentColor", "#ABCDEF", 'background-color="#ABCDEF"'],
    ["font", "serif", "Georgia"],
    ["font", "mono", "SFMono-Regular"],
    ["width", "wide", 'width="640px"'],
  ]) {
    const one = buildEmailTemplate(draft({ [key]: value }), business, customer);
    assert.ok(one.mjml.includes(expected), `${key} ${value} reaches the email HTML`);
  }

  assert.deepEqual(
    EMAIL_FONTS.map((font) => font.label),
    ["App sans", "Serif", "Mono", "Rounded sans"],
  );
  assert.deepEqual(
    EMAIL_WIDTHS.map((width) => width.label),
    ["Narrow (600)", "Wide (640)"],
  );
});

test("the plain-text part stays words only with no colours or styling", () => {
  const plainDraft = draft();
  const custom = draft({
    pageBackground: "#101820",
    contentBackground: "#222222",
    textColor: "#F8FAFC",
    accentColor: "#22c55e",
    font: "serif",
    width: "wide",
  });
  const plain = buildEmailTemplate(plainDraft, business, customer).text;
  const customText = buildEmailTemplate(custom, business, customer).text;
  assert.equal(customText, plain);
  assert.equal(customText.includes("#"), false);
  assert.equal(customText.includes("background"), false);
  assert.equal(customText.includes("font-family"), false);
  assert.equal(customText.includes("<"), false);
  assert.equal(customText, "Northline Studio\n\nHello Maria\n\nBody line\n\nOpen: https://example.com\n\n---\n\nBye");
});

test("the Design panel shows the fields, ready theme colours, reset and low-contrast line", () => {
  assert.deepEqual(
    EMAIL_COLOR_SETTINGS.map((setting) => setting.label),
    ["Page background", "Content background", "Text colour", "Button colour"],
  );
  assert.equal(EMAIL_DESIGN_SWATCHES.accentColor.length, 4);
  assert.deepEqual(
    EMAIL_DESIGN_SWATCHES.accentColor.map((swatch) => swatch.label),
    ["Charcoal", "Midnight", "Sand", "Forest"],
  );
  for (const setting of EMAIL_COLOR_SETTINGS) {
    assert.ok(EMAIL_DESIGN_SWATCHES[setting.key].length >= 4);
  }

  const safeDraft = draft();
  const html = renderToStaticMarkup(
    createElement(DesignPanel, {
      draft: safeDraft,
      fields: {},
      onChange: () => {},
      onReset: () => {},
    }),
  );
  assert.ok(html.includes("Design"));
  assert.ok(html.includes(EMAIL_DESIGN_COPY.description));
  assert.ok(html.includes(EMAIL_DESIGN_COPY.reset));
  for (const setting of EMAIL_COLOR_SETTINGS) {
    assert.ok(html.includes(setting.label), `shows ${setting.label}`);
    assert.ok(html.includes(`${setting.label} picker`), `has a picker for ${setting.label}`);
    assert.ok(html.includes(`aria-label="${setting.label} ready colours"`), `has ready colours for ${setting.label}`);
  }
  assert.equal((html.match(/type="color"/g) ?? []).length, 4);
  assert.ok(html.includes("Font"));
  assert.ok(html.includes("Width"));
  const panelSource = readFileSync("components/client/email-templates/DesignPanel.tsx", "utf8");
  assert.ok(panelSource.includes("EMAIL_FONTS"));
  assert.ok(panelSource.includes("EMAIL_WIDTHS"));
  assert.ok(html.includes("Charcoal for Button colour"));
  assert.ok(html.includes("Forest for Button colour"));
  assert.ok(html.includes("min-h-11"));
  assert.equal(html.includes("shadow-"), false);
  assert.equal(html.includes(EMAIL_DESIGN_COPY.lowContrast), false);
  assert.equal(emailTextTooClose(safeDraft.textColor, safeDraft.contentBackground), false);

  const lowDraft = draft({ textColor: "#FFFFFF", contentBackground: "#FFFFFF" });
  assert.equal(emailTextTooClose(lowDraft.textColor, lowDraft.contentBackground), true);
  const lowHtml = renderToStaticMarkup(
    createElement(DesignPanel, {
      draft: lowDraft,
      fields: {},
      onChange: () => {},
      onReset: () => {},
    }),
  );
  assert.ok(lowHtml.includes("The text may be hard to read on the content background."));
  assert.ok(lowHtml.includes('role="status"'));

  assert.equal(emailTemplateDraftSchema.safeParse({ ...lowDraft, blocks: lowDraft.blocks }).success, true);
  assert.equal(emailTemplateDraftSchema.safeParse({ ...safeDraft, pageBackground: "blue" }).success, false);
  assert.equal(emailTemplateDraftSchema.safeParse({ ...safeDraft, contentBackground: "#fff" }).success, false);
  assert.equal(emailTemplateDraftSchema.safeParse({ ...safeDraft, textColor: "red" }).success, false);
  assert.equal(emailTemplateDraftSchema.safeParse({ ...safeDraft, width: "huge" }).success, false);
  assert.equal(emailTemplateDraftSchema.safeParse({ ...safeDraft, font: "comic" }).success, false);
  assert.equal(emailTemplateDraftSchema.safeParse({ ...safeDraft, font: "rounded" }).success, true);

  const reset = defaultEmailDesign("#123456");
  assert.equal(reset.pageBackground, EMAIL_DESIGN_DEFAULTS.pageBackground);
  assert.equal(reset.contentBackground, EMAIL_DESIGN_DEFAULTS.contentBackground);
  assert.equal(reset.textColor, EMAIL_DESIGN_DEFAULTS.textColor);
  assert.equal(reset.accentColor, "#123456");
  assert.equal(reset.font, "sans");
  assert.equal(reset.width, "narrow");
});

test("the Design panel sits as the fourth small section above the block builder", () => {
  const workspace = readFileSync("components/client/EmailTemplatesWorkspace.tsx", "utf8");
  const starterAt = workspace.indexOf("<StarterDesigns");
  const designAt = workspace.indexOf("<DesignPanel");
  const paletteAt = workspace.indexOf('title="Blocks"');
  assert.ok(starterAt >= 0);
  assert.ok(designAt > starterAt, "Design sits below Starter designs");
  assert.ok(paletteAt > designAt, "Design sits above the block builder");
  assert.match(workspace, /defaultEmailDesign\(defaultAccentColor\)/);
  assert.match(workspace, /onChange=\{change\}/);
});
