/**
 * Splits the streamed JSON export into one part per kind, so the CSV zip reads
 * the same rows the JSON file holds. Only one kind is held at a time.
 */

export type ExportPart = { name: string; rows: Array<Record<string, unknown>> };

const ARRAY_START = /,"([a-z_]+)":\[/g;

function closeIndex(text: string, from: number): number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = from; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "[") depth += 1;
    else if (char === "]") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

export async function* exportKinds(
  chunks: AsyncIterable<string>,
): AsyncGenerator<ExportPart> {
  let buffer = "";
  let cursor = 0;
  for await (const chunk of chunks) {
    buffer += chunk;
    while (true) {
      ARRAY_START.lastIndex = cursor;
      const match = ARRAY_START.exec(buffer);
      if (!match) break;
      const open = (match.index ?? 0) + match[0].length - 1;
      const close = closeIndex(buffer, open);
      if (close < 0) break;
      const name = match[1] ?? "";
      const rows = JSON.parse(buffer.slice(open, close + 1)) as Array<Record<string, unknown>>;
      yield { name, rows };
      cursor = close + 1;
    }
    if (cursor > 65536) {
      buffer = buffer.slice(cursor);
      cursor = 0;
    }
  }
}

/** The business object, so a money column can name the business's own currency. */
export function businessCurrency(firstChunk: string): string {
  const text = firstChunk.slice(0, 4096);
  const found = /"currency_code":"([A-Za-z]{3})"/.exec(text);
  return found?.[1]?.toUpperCase() ?? "USD";
}
