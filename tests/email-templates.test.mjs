import { mock, test } from "bun:test";
import assert from "node:assert/strict";
import {
  EMAIL_BLOCK_TYPES,
  EMAIL_FONTS,
  EMAIL_PREVIEW_EMPTY,
  EMAIL_PREVIEW_SAMPLE_LINE,
  EMAIL_PREVIEW_WIDTHS,
  EMAIL_SUBJECT_HINT,
  EMAIL_SUBJECT_LONG_NOTE,
  EMAIL_SUBJECT_MAX_LENGTH,
  EMAIL_SUBJECT_RECOMMENDED_LENGTH,
  EMAIL_TEMPLATE_KINDS,
  EMAIL_TEMPLATE_KIND_LABELS,
  MERGE_TAGS,
  SAMPLE_TEMPLATES,
  buildEmailTemplate,
  copyEmailTemplateName,
  draftFromTemplate,
  emailPreviewMissingLine,
  emailSubjectCountLabel,
  emailSubjectIsLong,
  emailTemplateBodyIsEmpty,
  emailTemplateDraftSchema,
  emailTemplateFieldErrors,
  emailTemplateSaveSchema,
  insertMergeTag,
  mergeValues,
  missingMergeFields,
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

test("the tag list gives one plain line per tag and has no unsubscribe tag", () => {
  assert.deepEqual(
    MERGE_TAGS.map((tag) => tag.tag),
    [
      "{{customer.name}}",
      "{{customer.email}}",
      "{{lead.note}}",
      "{{lead.link}}",
      "{{business.name}}",
      "{{business.phone}}",
      "{{business.email}}",
      "{{business.booking_link}}",
      "{{payment.amount}}",
      "{{payment.plan}}",
      "{{payment.date}}",
      "{{invoice.number}}",
      "{{invoice.amount}}",
      "{{invoice.link}}",
      "{{quote.number}}",
      "{{quote.amount}}",
      "{{quote.link}}",
    ],
  );
  for (const tag of MERGE_TAGS) {
    assert.ok(tag.description.trim().length > 8, `${tag.tag} needs a plain description`);
    assert.equal(tag.description.includes("{{"), false);
    assert.equal(/\bunsubscribe\b/i.test(tag.tag), false);
  }
});

test("every listed merge field fills in a send and no unsupported field is offered", () => {
  const values = mergeValues(business, customer);
  for (const tag of MERGE_TAGS) {
    assert.ok(tag.key in values, `${tag.tag} has a value in sends`);
    assert.ok(tag.label.trim().length > 0, `${tag.tag} has a plain field name`);
  }
});

test("a merge field inserts at the cursor and replaces selected words", () => {
  const tag = "{{customer.name}}";
  const middle = insertMergeTag("Hello there", 6, 11, tag);
  assert.equal(middle.value, `Hello ${tag}`);
  assert.equal(middle.caret, 6 + tag.length);

  const selected = insertMergeTag("Hello there", 0, 5, "{{business.name}}");
  assert.equal(selected.value, "{{business.name}} there");
  assert.equal(selected.caret, "{{business.name}}".length);

  const end = insertMergeTag("Hi", 99, 100, "{{customer.email}}");
  assert.equal(end.value, "Hi{{customer.email}}");
  assert.equal(end.caret, "Hi{{customer.email}}".length);
});

test("the subject helper counts characters and flags a long subject", () => {
  assert.equal(EMAIL_SUBJECT_MAX_LENGTH, 200);
  assert.equal(EMAIL_SUBJECT_RECOMMENDED_LENGTH, 60);
  assert.equal(emailSubjectCountLabel("Hello"), "5 of 200 characters");
  assert.equal(emailSubjectIsLong("x".repeat(60)), false);
  assert.equal(emailSubjectIsLong("x".repeat(61)), true);
  assert.match(EMAIL_SUBJECT_HINT, /short/i);
  assert.match(EMAIL_SUBJECT_LONG_NOTE, /Long subject/);
});

test("the preview offers a narrow phone width and a wider desktop width", () => {
  const phone = EMAIL_PREVIEW_WIDTHS.find((option) => option.id === "phone");
  const desktop = EMAIL_PREVIEW_WIDTHS.find((option) => option.id === "desktop");
  assert.equal(phone?.label, "Phone");
  assert.equal(desktop?.label, "Desktop");
  assert.ok((phone?.width ?? 0) < (desktop?.width ?? 0));
  assert.match(phone?.className ?? "", /375/);
});

test("empty subject, empty body and no selected template have plain guidance", () => {
  assert.match(EMAIL_PREVIEW_EMPTY.noSubject, /Add a subject/);
  assert.equal(EMAIL_PREVIEW_EMPTY.noSelection, "No template selected.");
  assert.equal(EMAIL_PREVIEW_EMPTY.noBody, "This template is empty.");
  assert.equal(EMAIL_PREVIEW_SAMPLE_LINE, "Sample details are used: Maria Santos, Northline Studio.");
  assert.equal(emailTemplateBodyIsEmpty({ blocks: [] }), true);
  assert.equal(emailTemplateBodyIsEmpty({ blocks: [{ type: "logo" }, { type: "divider" }] }), true);
  assert.equal(emailTemplateBodyIsEmpty({ blocks: [{ type: "text", text: "   " }] }), true);
  assert.equal(
    emailTemplateBodyIsEmpty({
      blocks: [{ type: "button", label: "Book", url: "https://example.com" }],
    }),
    false,
  );
  assert.equal(emailTemplateBodyIsEmpty({ blocks: [{ type: "heading", text: "Hi" }] }), false);
  assert.equal(
    emailTemplateBodyIsEmpty({ blocks: [{ type: "spacer", size: "large" }] }),
    true,
  );
  assert.equal(
    emailTemplateBodyIsEmpty({
      blocks: [{ type: "image", url: "", alt: "", width: "full", link: "" }],
    }),
    true,
  );
  assert.equal(
    emailTemplateBodyIsEmpty({
      blocks: [
        {
          type: "image",
          url: "https://cdn.example.com/email/photo.png",
          alt: "The shop",
          width: "full",
          link: "",
        },
      ],
    }),
    false,
  );
});

test("a duplicate name starts with Copy of and stays inside the name limit", () => {
  assert.equal(copyEmailTemplateName("Winter follow-up"), "Copy of Winter follow-up");
  assert.equal(copyEmailTemplateName("  Follow up  "), "Copy of Follow up");
  const long = copyEmailTemplateName("x".repeat(100));
  assert.equal(long.startsWith("Copy of "), true);
  assert.equal(long.length <= 80, true);
});

test("a known merge field with no value gives one plain preview line", () => {
  const values = mergeValues(
    { name: "Northline Studio", phone: "", email: "", bookingLink: "", logoUrl: null },
    { name: "Maria Santos", email: "maria.santos@example.com" },
  );
  const template = {
    ...draft,
    subject: "Hello {{customer.name}}",
    blocks: [
      { type: "text", text: "Call {{business.phone}} or book {{business.booking_link}}." },
    ],
  };
  const missing = missingMergeFields(template, values);
  assert.deepEqual(missing, [
    { tag: "{{business.phone}}", label: "Business phone" },
    { tag: "{{business.booking_link}}", label: "Booking link" },
  ]);
  assert.equal(
    emailPreviewMissingLine([missing[0]]),
    "No value for Business phone ({{business.phone}}). It shows blank in the preview.",
  );
  assert.equal(
    emailPreviewMissingLine(missing),
    "No value for Business phone ({{business.phone}}), Booking link ({{business.booking_link}}). They show blank in the preview.",
  );
  assert.equal(emailPreviewMissingLine([]), null);
  assert.deepEqual(missingMergeFields({ ...template, blocks: [{ type: "text", text: "Hi" }] }, values), []);
});

test("every sample template validates and uses only allowed blocks", () => {
  assert.ok(SAMPLE_TEMPLATES.length >= 2);
  const leadNotice = SAMPLE_TEMPLATES.find((sample) => sample.id === "new-lead");
  assert.ok(leadNotice);
  assert.equal(leadNotice.kind, "new_leads");
  const leadBody = leadNotice.blocks.find((block) => block.type === "text")?.text ?? "";
  assert.ok(leadBody.includes("{{customer.name}}"));
  assert.ok(leadBody.includes("{{customer.email}}"));
  assert.ok(leadBody.includes("{{lead.note}}"));
  assert.ok(
    leadNotice.blocks.some(
      (block) => block.type === "button" && block.url === "{{lead.link}}",
    ),
  );
  const leadTags = MERGE_TAGS.map((tag) => tag.tag);
  assert.ok(leadTags.includes("{{lead.note}}"));
  assert.ok(leadTags.includes("{{lead.link}}"));
  assert.equal(mergeValues({ name: "Ana", phone: "", email: "", bookingLink: "", logoUrl: null })["lead.link"], "https://example.com/leads/sample-lead");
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
      applied.blocks.every((block) => EMAIL_BLOCK_TYPES.includes(block.type)),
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

test("image and spacer blocks render in the HTML and text, and a missing image does not break the send", async () => {
  const imageDraft = {
    ...draft,
    blocks: [
      {
        type: "image",
        url: "https://cdn.example.com/email/photo.webp",
        alt: "The studio team",
        width: "full",
        link: "https://example.com/visit",
      },
      { type: "spacer", size: "medium" },
      {
        type: "image",
        url: "https://cdn.example.com/email/deleted.png",
        alt: "Old workshop photo",
        width: "half",
        link: "",
      },
    ],
  };
  const rendered = await renderEmailTemplate(imageDraft, business, customer);
  assert.ok(rendered.html.includes('src="https://cdn.example.com/email/photo.webp"'));
  assert.ok(rendered.html.includes('alt="The studio team"'));
  assert.ok(rendered.html.includes('href="https://example.com/visit"'));
  assert.ok(rendered.html.includes('alt="Old workshop photo"'));
  assert.ok(rendered.text.includes("The studio team: https://example.com/visit"));
  assert.ok(rendered.text.includes("Old workshop photo"));
  assert.ok(rendered.html.includes("32px"));

  const missing = await renderEmailTemplate(
    {
      ...draft,
      blocks: [
        {
          type: "image",
          url: "",
          alt: "Studio front door",
          width: "full",
          link: "",
        },
        { type: "spacer", size: "large" },
      ],
    },
    business,
    customer,
  );
  assert.ok(missing.html.includes("Studio front door"));
  assert.equal(missing.html.includes("<img"), false);
  assert.ok(missing.text.includes("Studio front door"));
});

test("image and spacer blocks can be preview marked without changing the send render", async () => {
  const markedDraft = {
    ...draft,
    blocks: [
      { type: "image", url: "https://cdn.example.com/a.png", alt: "A", width: "half", link: "" },
      { type: "spacer", size: "small" },
    ],
  };
  const plain = await renderEmailTemplate(markedDraft, business, customer);
  const marked = await renderEmailTemplate(markedDraft, business, customer, {}, { markBlocks: true });
  assert.ok(marked.html.includes("email-block-0"));
  assert.ok(marked.html.includes("email-block-1"));
  assert.equal(marked.text, plain.text);
});

test("MJML renders the HTML version with no raw customer markup", async () => {
  const rendered = await renderEmailTemplate(draft, business, customer);
  assert.equal(rendered.subject, buildEmailTemplate(draft, business, customer).subject);
  assert.match(rendered.html, /<html/i);
  assert.equal(rendered.html.includes("<script>alert"), false);
  assert.ok(rendered.html.includes("Mia &lt;script&gt;"));
  assert.ok(rendered.text.length > 0);
  assert.ok(rendered.html.includes("https://example.com/book?a=1&amp;b=2"));
  assert.equal(rendered.html.includes("email-block-"), false);
});

test("the preview can mark each block for click editing without changing the send render", async () => {
  const plain = await renderEmailTemplate(draft, business, customer);
  const marked = await renderEmailTemplate(draft, business, customer, {}, { markBlocks: true });
  assert.equal(plain.html.includes("email-block-"), false);
  assert.ok(marked.html.includes("email-block-0"));
  assert.ok(marked.html.includes("email-block-5"));
  assert.equal(marked.subject, plain.subject);
  assert.equal(marked.text, plain.text);
});
