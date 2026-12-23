import type { EmailBlock, EmailBlockType } from "@/lib/email-templates";

export const EMAIL_BLOCK_LABELS: Record<EmailBlockType, string> = {
  heading: "Heading",
  text: "Text",
  button: "Button",
  logo: "Logo",
  image: "Image",
  spacer: "Spacer",
  divider: "Divider",
  footer: "Footer",
};

export function newEmailBlock(type: EmailBlockType): EmailBlock {
  if (type === "heading") return { type, text: "A heading" };
  if (type === "text") return { type, text: "Write your message here." };
  if (type === "button") return { type, label: "Open the link", url: "https://" };
  if (type === "image") {
    return { type, url: "", alt: "", width: "full", link: "" };
  }
  if (type === "spacer") return { type, size: "medium" };
  if (type === "footer") return { type, text: "You received this message from {{business.name}}." };
  return { type };
}

export function clampInsertIndex(index: number, length: number): number {
  if (!Number.isFinite(index)) return length;
  return Math.max(0, Math.min(Math.trunc(index), length));
}

export function insertEmailBlock(
  blocks: EmailBlock[],
  type: EmailBlockType,
  atIndex: number = blocks.length,
): EmailBlock[] {
  const at = clampInsertIndex(atIndex, blocks.length);
  return [...blocks.slice(0, at), newEmailBlock(type), ...blocks.slice(at)];
}

export function removeEmailBlock(blocks: EmailBlock[], index: number): EmailBlock[] {
  if (!Number.isInteger(index) || index < 0 || index >= blocks.length) return blocks;
  return blocks.filter((_, at) => at !== index);
}

/**
 * Move one block to a gap in the original list. A gap is the space before the
 * block at that index, and the gap after the last block is the list length.
 */
export function moveEmailBlock(
  blocks: EmailBlock[],
  fromIndex: number,
  gapIndex: number,
): { blocks: EmailBlock[]; index: number } {
  if (!Number.isInteger(fromIndex) || fromIndex < 0 || fromIndex >= blocks.length) {
    return { blocks, index: fromIndex };
  }
  const gap = clampInsertIndex(gapIndex, blocks.length);
  const next = [...blocks];
  const [moved] = next.splice(fromIndex, 1);
  if (!moved) return { blocks, index: fromIndex };
  const insertAt = Math.max(0, Math.min(gap > fromIndex ? gap - 1 : gap, next.length));
  if (insertAt === fromIndex) return { blocks, index: fromIndex };
  next.splice(insertAt, 0, moved);
  return { blocks: next, index: insertAt };
}

export function moveEmailBlockBy(
  blocks: EmailBlock[],
  index: number,
  direction: -1 | 1,
): { blocks: EmailBlock[]; index: number } {
  const target = index + direction;
  if (!Number.isInteger(index) || target < 0 || target >= blocks.length) {
    return { blocks, index };
  }
  const next = [...blocks];
  const moved = next[index];
  const other = next[target];
  if (!moved || !other) return { blocks, index };
  next[index] = other;
  next[target] = moved;
  return { blocks: next, index: target };
}

/** Where a selected block sits after another block moves from one place to another. */
export function indexAfterEmailBlockMove(
  selectedIndex: number,
  fromIndex: number,
  toIndex: number,
): number {
  if (selectedIndex === fromIndex) return toIndex;
  const without = selectedIndex > fromIndex ? selectedIndex - 1 : selectedIndex;
  return without >= toIndex ? without + 1 : without;
}

export function editableBlockField(block: EmailBlock, index: number): string | null {
  if (block.type === "heading" || block.type === "text" || block.type === "footer") {
    return `blocks.${index}.text`;
  }
  if (block.type === "button") return `blocks.${index}.label`;
  if (block.type === "image") return `blocks.${index}.alt`;
  return null;
}
