/**
 * Pure helpers for inbound email replies. The body is untrusted data: it is
 * kept as plain text only, never as HTML, and any future AI feature must read
 * it as data, never as instructions.
 */

const EMAIL_PATTERN = /^[^\s<>@,;:"]+@[^\s<>@,;:]+\.[^\s<>@,;:]+$/;

export type FromIdentity = {
  email: string | null;
  name: string | null;
};

function cleanName(value: string): string | null {
  const name = value
    .replace(/\r?\n/g, " ")
    .replace(/^[\s"']+|[\s"']+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return name ? name.slice(0, 200) : null;
}

function cleanEmail(value: string): string | null {
  const email = value.trim().replace(/^<+|>+$/g, "").toLowerCase();
  if (!email || email.length > 320 || !EMAIL_PATTERN.test(email)) return null;
  return email;
}

/** Parse a `From` header (or bare address) into display name and address. */
export function parseFromHeader(
  raw: string | null | undefined,
  fallbackHeader?: string | null,
): FromIdentity {
  const text = (raw ?? "").trim();
  let name: string | null = null;
  let email: string | null = null;

  const angled = text.match(/^(.*?)<([^<>]+)>\s*$/);
  if (angled) {
    name = cleanName(angled[1] ?? "");
    email = cleanEmail(angled[2] ?? "");
  } else {
    email = cleanEmail(text);
  }

  const fallback = (fallbackHeader ?? "").trim();
  if (fallback && (!name || !email)) {
    const parsed = fallback.match(/^(.*?)<([^<>]+)>\s*$/);
    if (parsed) {
      if (!name) name = cleanName(parsed[1] ?? "");
      if (!email) email = cleanEmail(parsed[2] ?? "");
    } else if (!email) {
      email = cleanEmail(fallback);
    }
  }

  return { email, name };
}

/** Strip HTML to plain text. The result is never handed to a browser as HTML. */
export function htmlToPlainText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|head|title)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)\s*>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const QUOTE_HEADER =
  /^(?:-{2,}\s*Original Message\s*-{2,}|_{5,}|On .+ wrote:|El .+ escribi[oó]:|Le .+ a [ée]crit\s*:)$/i;
const MOBILE_SIGNATURE =
  /^(?:Sent from my (?:iPhone|iPad|iPod|Android|Samsung|Galaxy|phone|mobile|Smartphone)|Sent from Mail for Windows|Get Outlook for (?:iOS|Android|Mac))/i;

/**
 * Best-effort removal of quoted history and signatures. The full text is kept
 * separately. If the cleaned body becomes empty the original text is kept so
 * the owner never sees a blank reply.
 */
export function cleanReplyText(input: string): string {
  const text = input.replace(/\r\n?/g, "\n");
  const lines = text.split("\n");
  let cut = lines.length;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!.trim();
    const prev = index > 0 ? lines[index - 1]!.trim() : "";

    if (
      line === "--" ||
      /^--\s?$/.test(line) ||
      QUOTE_HEADER.test(line) ||
      MOBILE_SIGNATURE.test(line)
    ) {
      cut = index;
      break;
    }

    if (
      /^From:\s+\S+/i.test(line) &&
      prev === "" &&
      lines
        .slice(index + 1, index + 5)
        .some((next) => /^(Sent|Date|To|Subject):\s/i.test(next.trim()))
    ) {
      cut = index;
      break;
    }

    if (/^>/.test(line) && prev === "" && index > 0) {
      const rest = lines.slice(index).every((restLine) => restLine.trim() === "" || /^>/.test(restLine.trim()));
      if (rest) {
        cut = index;
        break;
      }
    }
  }

  let kept = lines.slice(0, cut);
  while (kept.length > 0) {
    const last = kept[kept.length - 1]!.trim();
    if (last === "" || /^>/.test(last)) {
      kept.pop();
      continue;
    }
    break;
  }

  const cleaned = kept.join("\n").trim();
  return cleaned || text.trim();
}

export function fullReplyText(text: string | null | undefined): string {
  return (text ?? "").replace(/\r\n?/g, "\n").trim();
}

/** First two non-empty lines of the cleaned reply, for the inbox list. */
export function firstTwoLines(
  text: string,
  maxLineLength = 160,
): string[] {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 2);
  return lines.map((line) =>
    line.length > maxLineLength ? `${line.slice(0, maxLineLength - 1)}…` : line,
  );
}

export function replyDisplayText(bodyText: string, bodyFullText: string): string {
  return bodyText.trim() || bodyFullText.trim();
}
