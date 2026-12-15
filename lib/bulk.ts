export const BULK_BATCH_SIZE = 100;

export type BulkAction = "archive" | "remove";
export type BulkNoun = "contact" | "lead" | "deal";

export type BulkOutcome = {
  error: string | null;
  changed: number;
  refused: number;
};

export function bulkCountWord(noun: BulkNoun, count: number): string {
  if (count === 1) return noun;
  return noun === "contact" ? "contacts" : noun === "lead" ? "leads" : "deals";
}

export function bulkBatches(ids: string[], size = BULK_BATCH_SIZE): string[][] {
  const batches: string[][] = [];
  for (let index = 0; index < ids.length; index += size) {
    batches.push(ids.slice(index, index + size));
  }
  return batches;
}

export function bulkPressLabel(action: BulkAction, noun: BulkNoun, count: number): string {
  const verb = action === "archive" ? "Archive" : "Remove";
  return `${verb} ${count} ${bulkCountWord(noun, count)}`;
}

export function bulkConfirmSentence(action: BulkAction, noun: BulkNoun, count: number): string {
  const subject = `${count} ${bulkCountWord(noun, count)}`;
  if (action === "archive") {
    if (noun === "deal") {
      return count === 1
        ? "The deal leaves the board and keeps its data."
        : `${subject} leave the board and keep their data.`;
    }
    return count === 1
      ? `${subject} leaves the list and keeps its data.`
      : `${subject} leave the list and keep their data.`;
  }
  if (noun === "deal") {
    return count === 1
      ? "The deal moves to the bin for 30 days."
      : `${subject} move to the bin for 30 days.`;
  }
  return count === 1
    ? `${subject} moves to the bin for 30 days, and you can restore it.`
    : `${subject} move to the bin for 30 days, and you can restore them.`;
}

export function bulkPastTense(action: BulkAction, noun: BulkNoun, count: number): string {
  const subject = `${count} ${bulkCountWord(noun, count)}`;
  if (action === "archive") {
    return count === 1 ? `${subject} was archived.` : `${subject} were archived.`;
  }
  return count === 1 ? `${subject} was removed.` : `${subject} were removed.`;
}

export function bulkProgressLine(
  action: BulkAction,
  noun: BulkNoun,
  done: number,
  total: number,
): string {
  const verb = action === "archive" ? "Archiving" : "Removing";
  const all = `${total} ${bulkCountWord(noun, total)}`;
  return done > 0 && done < total ? `${verb} ${done} of ${all}…` : `${verb} ${all}…`;
}

export function bulkRefusedSentence(noun: BulkNoun, count: number): string {
  const subject = `${count} ${bulkCountWord(noun, count)}`;
  return count === 1
    ? `${subject} could not be changed.`
    : `${subject} could not be changed.`;
}

export function bulkStoppedSentence(
  action: BulkAction,
  noun: BulkNoun,
  changed: number,
  notChanged: number,
): string {
  return `${bulkPastTense(action, noun, changed)} ${notChanged} ${bulkCountWord(noun, notChanged)} did not change.`;
}
