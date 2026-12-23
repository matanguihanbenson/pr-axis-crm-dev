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
  buildEmailTemplate,
  emailTemplateDraftSchema,
  emailTemplateSaveSchema,
  newEmailTemplateDraft,
} from "@/lib/email-templates";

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
