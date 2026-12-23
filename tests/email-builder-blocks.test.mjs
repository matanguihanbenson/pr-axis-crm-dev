import { test } from "bun:test";
import assert from "node:assert/strict";
import {
  EMAIL_BLOCK_LABELS,
  clampInsertIndex,
  editableBlockField,
  indexAfterEmailBlockMove,
  insertEmailBlock,
  moveEmailBlock,
  moveEmailBlockBy,
  newEmailBlock,
  removeEmailBlock,
} from "@/lib/email-builder";
import {
  EMAIL_BLOCK_TYPES,
  EMAIL_IMAGE_WIDTHS,
  EMAIL_SPACER_HEIGHTS,
  EMAIL_SPACER_SIZES,
  buildEmailTemplate,
  draftFromTemplate,
  emailTemplateDraftSchema,
  emailTemplatePreviewSchema,
  emailTemplateSaveSchema,
  newEmailTemplateDraft,
} from "@/lib/email-templates";
import {
  EMAIL_IMAGE_COPY,
  EMAIL_IMAGE_MAX_BYTES,
  validateEmailImageFile,
} from "@/lib/email-images";

const business = {
  name: "Northline Studio",
  phone: "+1 555 0100",
  email: "hello@northline.studio",
  bookingLink: "https://example.com/book",
  logoUrl: null,
};

const customer = { name: "Maria Santos", email: "maria.santos@example.com" };

function sampleBlocks() {
  return [
    { type: "heading", text: "One" },
    { type: "text", text: "Two" },
    { type: "footer", text: "Three" },
  ];
}

test("every palette block has a name and the existing block shape", () => {
  assert.deepEqual([...EMAIL_BLOCK_TYPES], [
    "heading",
    "text",
    "button",
    "logo",
    "image",
    "spacer",
    "divider",
    "footer",
  ]);
  for (const type of EMAIL_BLOCK_TYPES) {
    assert.ok(EMAIL_BLOCK_LABELS[type].length > 0);
    const block = newEmailBlock(type);
    assert.equal(block.type, type);
  }
  assert.deepEqual(newEmailBlock("button"), {
    type: "button",
    label: "Open the link",
    url: "https://",
  });
  assert.deepEqual(newEmailBlock("divider"), { type: "divider" });
  assert.deepEqual(newEmailBlock("image"), {
    type: "image",
    url: "",
    alt: "",
    width: "full",
    link: "",
  });
  assert.deepEqual(newEmailBlock("spacer"), { type: "spacer", size: "medium" });
});

test("a palette block inserts into any gap and clamps an out of range place", () => {
  const blocks = sampleBlocks();
  const atStart = insertEmailBlock(blocks, "logo", 0);
  assert.deepEqual(atStart.map((block) => block.type), ["logo", "heading", "text", "footer"]);
  assert.equal(blocks.length, 3, "adding does not change the old list");

  const inMiddle = insertEmailBlock(blocks, "button", 2);
  assert.deepEqual(inMiddle.map((block) => block.type), [
    "heading",
    "text",
    "button",
    "footer",
  ]);

  assert.deepEqual(
    insertEmailBlock(blocks, "divider", 99).map((block) => block.type),
    ["heading", "text", "footer", "divider"],
  );
  assert.equal(insertEmailBlock(blocks, "divider", -4)[0]?.type, "divider");
  assert.equal(clampInsertIndex(Number.NaN, 3), 3);
});

test("dragging a block moves it to the drop gap and reports its new place", () => {
  const blocks = sampleBlocks();
  const firstToEnd = moveEmailBlock(blocks, 0, 3);
  assert.deepEqual(
    firstToEnd.blocks.map((block) => block.type),
    ["text", "footer", "heading"],
  );
  assert.equal(firstToEnd.index, 2);

  const lastToStart = moveEmailBlock(blocks, 2, 0);
  assert.deepEqual(
    lastToStart.blocks.map((block) => block.type),
    ["footer", "heading", "text"],
  );
  assert.equal(lastToStart.index, 0);

  const middleDown = moveEmailBlock(blocks, 1, 3);
  assert.deepEqual(
    middleDown.blocks.map((block) => block.type),
    ["heading", "footer", "text"],
  );
  assert.equal(middleDown.index, 2);

  const samePlace = moveEmailBlock(blocks, 1, 1);
  assert.equal(samePlace.blocks, blocks);
  assert.equal(samePlace.index, 1);

  const badIndex = moveEmailBlock(blocks, 7, 0);
  assert.equal(badIndex.blocks, blocks);
});

test("moving a block keeps the selected block with its own card", () => {
  assert.equal(indexAfterEmailBlockMove(3, 3, 1), 1);
  assert.equal(indexAfterEmailBlockMove(1, 3, 1), 2);
  assert.equal(indexAfterEmailBlockMove(0, 3, 1), 0);
  assert.equal(indexAfterEmailBlockMove(0, 0, 2), 2);
  assert.equal(indexAfterEmailBlockMove(1, 0, 2), 0);
  assert.equal(indexAfterEmailBlockMove(2, 0, 2), 1);
});

test("the arrow presses move a block one step and stop at the ends", () => {
  const blocks = sampleBlocks();
  const down = moveEmailBlockBy(blocks, 0, 1);
  assert.deepEqual(down.blocks.map((block) => block.type), ["text", "heading", "footer"]);
  assert.equal(down.index, 1);

  const up = moveEmailBlockBy(blocks, 2, -1);
  assert.deepEqual(up.blocks.map((block) => block.type), ["heading", "footer", "text"]);
  assert.equal(up.index, 1);

  assert.equal(moveEmailBlockBy(blocks, 0, -1).blocks, blocks);
  assert.equal(moveEmailBlockBy(blocks, 2, 1).blocks, blocks);
});

test("removing a block drops only that block", () => {
  const blocks = sampleBlocks();
  assert.deepEqual(
    removeEmailBlock(blocks, 1).map((block) => block.type),
    ["heading", "footer"],
  );
  assert.equal(blocks.length, 3);
  assert.equal(removeEmailBlock(blocks, 9), blocks);
  assert.equal(removeEmailBlock(blocks, -1), blocks);
});

test("the edit panel finds the words field for each editable block", () => {
  assert.equal(editableBlockField({ type: "heading", text: "Hi" }, 2), "blocks.2.text");
  assert.equal(editableBlockField({ type: "text", text: "Hi" }, 0), "blocks.0.text");
  assert.equal(editableBlockField({ type: "footer", text: "Bye" }, 4), "blocks.4.text");
  assert.equal(
    editableBlockField({ type: "button", label: "Book", url: "https://example.com" }, 1),
    "blocks.1.label",
  );
  assert.equal(editableBlockField({ type: "logo" }, 0), null);
  assert.equal(editableBlockField({ type: "divider" }, 0), null);
  assert.equal(
    editableBlockField(
      { type: "image", url: "https://example.com/a.png", alt: "Studio", width: "full", link: "" },
      3,
    ),
    "blocks.3.alt",
  );
  assert.equal(editableBlockField({ type: "spacer", size: "large" }, 0), null);
});

test("added, moved and removed blocks validate for save and render in their new order", () => {
  let blocks = sampleBlocks();
  blocks = insertEmailBlock(blocks, "button", 1);
  blocks = moveEmailBlock(blocks, 3, 0).blocks;
  blocks = removeEmailBlock(blocks, 2);
  assert.deepEqual(blocks.map((block) => block.type), ["footer", "heading", "text"]);

  const draft = {
    ...newEmailTemplateDraft("#60a5fa"),
    name: "Reordered blocks",
    subject: "Hello {{customer.name}}",
    blocks,
  };
  assert.equal(emailTemplateDraftSchema.safeParse(draft).success, true);
  assert.equal(
    emailTemplateSaveSchema.safeParse({ ...draft, id: crypto.randomUUID() }).success,
    true,
  );

  const built = buildEmailTemplate(draft, business, customer);
  assert.ok(built.text.indexOf("Three") < built.text.indexOf("One"));
  assert.ok(built.text.indexOf("One") < built.text.indexOf("Two"));

  assert.equal(
    emailTemplateSaveSchema.safeParse({ ...draft, blocks: removeEmailBlock(blocks, 0) }).success,
    true,
  );
  assert.equal(
    emailTemplateSaveSchema.safeParse({ ...draft, blocks: [] }).success,
    false,
    "removing every block leaves nothing to save",
  );
});

test("preview block markers are added only when asked and leave the send words alone", () => {
  const draft = {
    ...newEmailTemplateDraft("#60a5fa"),
    name: "Marked blocks",
    subject: "Hello",
    blocks: sampleBlocks(),
  };
  const plain = buildEmailTemplate(draft, business, customer);
  const marked = buildEmailTemplate(draft, business, customer, {}, { markBlocks: true });
  assert.equal(plain.mjml.includes("email-block-"), false);
  assert.ok(marked.mjml.includes('css-class="email-block-0"'));
  assert.ok(marked.mjml.includes('css-class="email-block-2"'));
  assert.equal(marked.subject, plain.subject);
  assert.equal(marked.text, plain.text);
});

test("image width, spacer size and image upload limits offer the expected choices", () => {
  assert.deepEqual(
    EMAIL_IMAGE_WIDTHS.map((option) => [option.id, option.label]),
    [
      ["full", "Full width"],
      ["half", "Half width"],
    ],
  );
  assert.deepEqual(
    EMAIL_SPACER_SIZES.map((option) => [option.id, option.label]),
    [
      ["small", "Small"],
      ["medium", "Medium"],
      ["large", "Large"],
    ],
  );
  assert.ok(EMAIL_SPACER_HEIGHTS.small < EMAIL_SPACER_HEIGHTS.medium);
  assert.ok(EMAIL_SPACER_HEIGHTS.medium < EMAIL_SPACER_HEIGHTS.large);

  assert.deepEqual(validateEmailImageFile({ name: "photo.png", size: 1024, type: "image/png" }), {
    ok: true,
    extension: "png",
    mimeType: "image/png",
  });
  assert.deepEqual(validateEmailImageFile({ name: "photo.jpeg", size: 1024, type: "image/jpeg" }), {
    ok: true,
    extension: "jpg",
    mimeType: "image/jpeg",
  });
  assert.deepEqual(validateEmailImageFile({ name: "photo.webp", size: 1024, type: "image/webp" }), {
    ok: true,
    extension: "webp",
    mimeType: "image/webp",
  });
  assert.equal(
    validateEmailImageFile({ name: "photo.webp", size: EMAIL_IMAGE_MAX_BYTES + 1, type: "image/webp" })
      .error,
    EMAIL_IMAGE_COPY.tooBig,
  );
  assert.equal(
    validateEmailImageFile({ name: "photo.gif", size: 100, type: "image/gif" }).error,
    EMAIL_IMAGE_COPY.badType,
  );
  assert.equal(
    validateEmailImageFile({ name: "photo.jpg", size: 100, type: "image/png" }).error,
    EMAIL_IMAGE_COPY.badType,
  );
  assert.equal(
    validateEmailImageFile({ name: "photo.png", size: 0, type: "image/png" }).error,
    EMAIL_IMAGE_COPY.choose,
  );
});

test("an image renders its alt text, width and optional link and a spacer adds its height", () => {
  const image = {
    type: "image",
    url: "https://cdn.example.com/email/studio.webp",
    alt: "Our studio on Main Street",
    width: "full",
    link: "https://example.com/visit",
  };
  const built = buildEmailTemplate(
    {
      ...newEmailTemplateDraft("#60a5fa"),
      name: "Image and space",
      subject: "Hello",
      blocks: [
        { type: "heading", text: "Come in" },
        image,
        { type: "spacer", size: "large" },
        { type: "footer", text: "See you soon." },
      ],
    },
    business,
    customer,
  );
  assert.ok(built.mjml.includes("<mj-image"));
  assert.ok(built.mjml.includes('src="https://cdn.example.com/email/studio.webp"'));
  assert.ok(built.mjml.includes('alt="Our studio on Main Street"'));
  assert.ok(built.mjml.includes('width="536px"'));
  assert.ok(built.mjml.includes('href="https://example.com/visit"'));
  assert.ok(built.mjml.includes('<mj-spacer height="32px" />'));
  assert.ok(built.text.includes("Our studio on Main Street: https://example.com/visit"));

  const half = buildEmailTemplate(
    {
      ...newEmailTemplateDraft("#60a5fa"),
      name: "Half image",
      subject: "Hello",
      blocks: [{ ...image, width: "half", link: "" }, { type: "spacer", size: "small" }],
    },
    business,
    customer,
  );
  assert.ok(half.mjml.includes('width="268px"'));
  assert.equal(half.mjml.includes('href="'), false);
  assert.ok(half.mjml.includes('<mj-spacer height="8px" />'));
  assert.equal(half.text.includes("https://example.com/visit"), false);
});

test("a missing image stays safe in preview and send and shows a plain fallback", () => {
  const missingBlock = {
    type: "image",
    url: "",
    alt: "Studio front door",
    width: "full",
    link: "https://example.com/visit",
  };
  const draft = {
    ...newEmailTemplateDraft("#60a5fa"),
    name: "Missing image",
    subject: "Hello",
    blocks: [missingBlock],
  };
  assert.equal(emailTemplatePreviewSchema.safeParse(draft).success, true);
  assert.equal(
    emailTemplateSaveSchema.safeParse({ ...draft, blocks: [{ ...missingBlock, url: "javascript:alert(1)" }] })
      .success,
    false,
  );
  assert.equal(
    emailTemplateSaveSchema.safeParse({ ...draft, blocks: [{ ...missingBlock, alt: "" }] }).success,
    false,
  );
  assert.equal(
    emailTemplateSaveSchema.safeParse({ ...draft, blocks: [{ ...missingBlock, alt: "One\nTwo" }] }).success,
    false,
  );
  assert.equal(
    emailTemplateSaveSchema.safeParse({ ...draft, blocks: [{ ...missingBlock, width: "wide" }] }).success,
    false,
  );
  assert.equal(
    emailTemplateSaveSchema.safeParse({ ...draft, blocks: [{ type: "spacer", size: "huge" }] }).success,
    false,
  );

  const built = buildEmailTemplate(draft, business, customer);
  assert.equal(built.mjml.includes("<mj-image"), false);
  assert.ok(built.mjml.includes("Studio front door"));
  assert.ok(built.mjml.includes('href="https://example.com/visit"'));
  assert.ok(built.text.includes("Studio front door: https://example.com/visit"));
});

test("image and spacer blocks save, reload and keep their fields", () => {
  const blocks = [
    {
      type: "image",
      url: "https://cdn.example.com/email/team.jpeg",
      alt: "The team outside the shop",
      width: "half",
      link: "",
    },
    { type: "spacer", size: "small" },
    { type: "text", text: "See you soon." },
  ];
  assert.equal(
    emailTemplateSaveSchema.safeParse({
      ...newEmailTemplateDraft("#60a5fa"),
      name: "Saved image and spacer",
      subject: "Hello",
      blocks,
    }).success,
    true,
  );
  const record = {
    ...newEmailTemplateDraft("#60a5fa"),
    id: crypto.randomUUID(),
    tenantId: "tenant-a",
    name: "Saved image and spacer",
    subject: "Hello",
    blocks,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const reloaded = draftFromTemplate(record);
  assert.deepEqual(reloaded.blocks, blocks);
  assert.equal(reloaded.blocks[0].width, "half");
  assert.equal(reloaded.blocks[1].size, "small");
  assert.equal(emailTemplateDraftSchema.safeParse(reloaded).success, true);
  assert.equal(emailTemplateSaveSchema.safeParse({ ...reloaded, id: record.id }).success, true);
});
