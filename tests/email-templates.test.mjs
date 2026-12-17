import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import {
  EMAIL_FONTS,
  EMAIL_TEMPLATE_KINDS,
  EMAIL_TEMPLATE_KIND_LABELS,
  MERGE_TAGS,
  SAMPLE_TEMPLATES,
  buildEmailTemplate,
  draftFromTemplate,
  emailTemplateDraftSchema,
  emailTemplateFieldErrors,
  emailTemplateSaveSchema,
  newEmailTemplateDraft,
  unknownMergeTags,
} from "@/lib/email-templates";

mock.module("server-only", () => ({}));
const { renderEmailTemplate } = await import("@/lib/mail/email-template-render");

const business = {
  name: 'Ana <b>Shop</b> & "Co"',
  phone: "+1 <555>",
  email: "ana@example.com",
  bookingLink: "https://example.com/book?a=1&b=2",
  logoUrl: 'https://cdn.example.com/logo.png?x=1&y="2"',
};

const customer = {
  name: 'Mia <script>alert("x")</script> & Co',
  email: "mia@example.com",
};

const draft = {
  name: "A test template",
  kind: "general",
  subject: "Hello {{customer.name}} from {{business.name}}",
  blocks: [
    { type: "logo" },
    { type: "heading", text: "Hi {{customer.name}}" },
    { type: "text", text: "Line 1\n{{customer.name}} at {{business.name}}" },
    { type: "button", label: "Book {{customer.name}}", url: "{{business.booking_link}}" },
    { type: "divider" },
    { type: "footer", text: "From {{business.name}}" },
  ],
  accentColor: "#60a5fa",
  font: "sans",
};

test("the editor offers general message, new leads notice, payment receipt and invoice email kinds", () => {
  assert.deepEqual([...EMAIL_TEMPLATE_KINDS], ["general", "new_leads", "receipt", "invoice"]);
  assert.equal(EMAIL_TEMPLATE_KIND_LABELS.invoice, "Invoice email");
  assert.ok(EMAIL_FONTS.length >= 3);
  assert.ok(EMAIL_FONTS.every((font) => !font.stack.includes("<") && !font.stack.includes(">")));
});

test("the tag list gives one plain line per tag and has no unsubscribe or invoice tag", () => {
  assert.deepEqual(
    MERGE_TAGS.map((tag) => tag.tag),
    [
      "{{customer.name}}",
      "{{customer.email}}",
      "{{business.name}}",
      "{{business.phone}}",
      "{{business.email}}",
      "{{business.booking_link}}",
      "{{payment.amount}}",
      "{{payment.plan}}",
      "{{payment.date}}",
    ],
  );
  for (const tag of MERGE_TAGS) {
    assert.ok(tag.description.trim().length > 8, `${tag.tag} needs a plain description`);
    assert.equal(tag.description.includes("{{"), false);
    assert.equal(/\b(unsubscribe|invoice)\b/i.test(tag.tag), false);
  }
});

test("every sample template validates and uses only allowed blocks", () => {
  assert.ok(SAMPLE_TEMPLATES.length >= 2);
  for (const sample of SAMPLE_TEMPLATES) {
    const asRecord = {
      ...newEmailTemplateDraft("#60a5fa"),
      ...sample,
      id: `id-${sample.id}`,
      tenantId: "tenant-a",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const applied = draftFromTemplate(asRecord);
    const parsed = emailTemplateDraftSchema.safeParse(applied);
    assert.equal(parsed.success, true, `${sample.name}: ${JSON.stringify(parsed.error?.issues)}`);
    assert.ok(
      applied.blocks.every((block) =>
        ["heading", "text", "button", "logo", "divider", "footer"].includes(block.type),
      ),
    );
  }
});

test("the schema refuses a bad color, a two line subject, a bad link and too many blocks", () => {
  const base = newEmailTemplateDraft("#60a5fa");
  const filled = { ...base, name: "Welcome", subject: "Hello" };

  assert.equal(emailTemplateDraftSchema.safeParse(filled).success, true);
  assert.equal(emailTemplateDraftSchema.safeParse({ ...filled, accentColor: "blue" }).success, false);
  assert.equal(emailTemplateDraftSchema.safeParse({ ...filled, subject: "Hello\nBcc: x@y.z" }).success, false);
  assert.equal(emailTemplateDraftSchema.safeParse({ ...filled, blocks: [] }).success, false);
  assert.equal(
    emailTemplateDraftSchema.safeParse({
      ...filled,
      blocks: Array.from({ length: 21 }, () => ({ type: "divider" })),
    }).success,
    false,
  );

  const badButton = {
    ...filled,
    blocks: [{ type: "button", label: "Open", url: "javascript:alert(1)" }],
  };
  const parsed = emailTemplateDraftSchema.safeParse(badButton);
  assert.equal(parsed.success, false);
  if (!parsed.success) {
    assert.deepEqual(emailTemplateFieldErrors(parsed.error), {
      blocks: "Use a full link, starting with https://, mailto: or tel:.",
    });
  }

  assert.equal(
    emailTemplateSaveSchema.safeParse({ ...filled, id: "not-a-uuid" }).success,
    false,
  );
});

test("every filled value is escaped once in the HTML and left readable in the text", () => {
  const built = buildEmailTemplate(draft, business, customer);

  assert.equal(
    built.subject,
    'Hello Mia <script>alert("x")</script> & Co from Ana <b>Shop</b> & "Co"',
  );
  assert.equal(built.mjml.includes("<script>"), false, "a customer name cannot add a script tag");
  assert.equal(built.mjml.includes("<b>Shop</b>"), false, "a business name cannot add markup");
  assert.ok(built.mjml.includes("Mia &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; Co"));
  assert.equal(built.mjml.includes("&amp;lt;"), false, "a filled value must not be escaped twice");
  assert.ok(built.mjml.includes("https://example.com/book?a=1&amp;b=2"));
  assert.ok(built.mjml.includes("https://cdn.example.com/logo.png?x=1&amp;y=&quot;2&quot;"));
  assert.equal(built.mjml.includes("{{customer.name}}"), false);
  assert.ok(built.text.includes(customer.name));
  assert.ok(built.text.includes("Book Mia <script>"));
});

test("a tag value is never filled twice, so one tag cannot expand into another", () => {
  const built = buildEmailTemplate(
    {
      ...draft,
      subject: "Hello {{customer.name}}",
      blocks: [{ type: "text", text: "For {{customer.name}}" }],
    },
    business,
    { name: "{{business.name}}", email: "mia@example.com" },
  );
  assert.equal(built.subject, "Hello {{business.name}}");
  assert.ok(built.mjml.includes("For {{business.name}}"));
});

test("an empty booking link leaves the button words without a dead link", () => {
  const built = buildEmailTemplate(
    {
      ...draft,
      blocks: [{ type: "button", label: "Book a time", url: "{{business.booking_link}}" }],
    },
    { ...business, bookingLink: "", logoUrl: null },
    customer,
  );
  assert.equal(built.mjml.includes("<mj-button"), false);
  assert.equal(built.mjml.includes('href="#"'), false);
  assert.ok(built.mjml.includes("Book a time"));
  assert.equal(built.text, "Book a time");
});

test("a missing logo falls back to the escaped business name", () => {
  const built = buildEmailTemplate(
    { ...draft, blocks: [{ type: "logo" }] },
    { ...business, logoUrl: null },
    customer,
  );
  assert.equal(built.mjml.includes("<mj-image"), false);
  assert.ok(built.mjml.includes("Ana &lt;b&gt;Shop&lt;/b&gt; &amp; &quot;Co&quot;"));
});

test("an unknown tag stays as typed and is escaped as literal text", () => {
  const unknown = { ...draft, blocks: [{ type: "text", text: "Unsubscribe: {{unsubscribe}}" }] };
  const built = buildEmailTemplate(unknown, business, customer);
  assert.ok(built.mjml.includes("Unsubscribe: {{unsubscribe}}"));
  assert.ok(built.text.includes("{{unsubscribe}}"));
  assert.deepEqual(unknownMergeTags(unknown), ["{{unsubscribe}}"]);
});

test("payment receipt merge tags fill the amount, plan name and date without escaping twice", () => {
  const built = buildEmailTemplate(
    {
      ...draft,
      kind: "receipt",
      subject: "Receipt from {{business.name}}",
      blocks: [
        { type: "logo" },
        { type: "heading", text: "Payment received" },
        { type: "text", text: "Amount: {{payment.amount}}\nPlan: {{payment.plan}}\nDate: {{payment.date}}" },
      ],
    },
    business,
    customer,
    {
      "payment.amount": "$19",
      "payment.plan": "Growth",
      "payment.date": "16 December 2026",
    },
  );
  assert.equal(built.subject, 'Receipt from Ana <b>Shop</b> & "Co"');
  assert.ok(built.text.includes("Amount: $19"));
  assert.ok(built.text.includes("Plan: Growth"));
  assert.ok(built.text.includes("Date: 16 December 2026"));
  assert.equal(built.mjml.includes("{{payment."), false);
});

test("MJML renders the HTML version with no raw customer markup", async () => {
  const rendered = await renderEmailTemplate(draft, business, customer);
  assert.equal(rendered.subject, buildEmailTemplate(draft, business, customer).subject);
  assert.match(rendered.html, /<html/i);
  assert.equal(rendered.html.includes("<script>alert"), false);
  assert.ok(rendered.html.includes("Mia &lt;script&gt;"));
  assert.ok(rendered.text.length > 0);
  assert.ok(rendered.html.includes("https://example.com/book?a=1&amp;b=2"));
});
