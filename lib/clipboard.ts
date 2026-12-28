/**
 * The one clipboard step. The outcome is a value, so a browser refusal reads as
 * a plain failure, never a thrown error.
 */

export type ClipboardWriter = {
  writeText: (text: string) => Promise<void>;
};

export async function copyText(
  value: string,
  clipboard?: ClipboardWriter,
): Promise<boolean> {
  try {
    const target =
      clipboard ?? (typeof navigator !== "undefined" ? navigator.clipboard : undefined);
    if (!target) return false;
    await target.writeText(value);
    return true;
  } catch {
    return false;
  }
}
