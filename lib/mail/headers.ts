export type HeaderFailure = "empty" | "newline" | "control" | "header_start";

export type CleanHeader =
  | { ok: true; value: string }
  | { ok: false; reason: HeaderFailure };

/**
 * One value that may go in a header. A line break, a control character, a
 * leading space (a folded continuation line), a leading colon, or a value that
 * starts with the shape of a new header is refused, never cleaned and sent.
 */
export function cleanHeaderValue(value: unknown): CleanHeader {
  if (typeof value !== "string" || value === "") {
    return { ok: false, reason: "empty" };
  }
  if (/[\r\n]/.test(value)) return { ok: false, reason: "newline" };
  if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(value)) {
    return { ok: false, reason: "control" };
  }
  if (/^[ \t]/.test(value) || value.startsWith(":")) {
    return { ok: false, reason: "header_start" };
  }
  return { ok: true, value };
}

const ENCODED_PREFIX = "=?UTF-8?B?";
const ENCODED_SUFFIX = "?=";

/**
 * A subject safe to write. A line break is refused before the encode, and a
 * subject outside printable ASCII is encoded as one RFC 2047 word instead of
 * being passed as raw bytes.
 */
export function encodeSubject(value: unknown): CleanHeader {
  const cleaned = cleanHeaderValue(value);
  if (!cleaned.ok) return cleaned;

  if (/^[\x20-\x7E]*$/.test(cleaned.value)) return cleaned;

  return {
    ok: true,
    value: `${ENCODED_PREFIX}${Buffer.from(cleaned.value, "utf8").toString("base64")}${ENCODED_SUFFIX}`,
  };
}
