import "server-only";

import { timingSafeEqual } from "node:crypto";

/**
 * The review token is a bearer secret in a URL, so the compare runs in constant
 * time. Length is checked first because timingSafeEqual throws on a mismatch;
 * the token length is fixed by the migration's default, so that leaks nothing.
 */
export function reviewTokenMatches(expected: string, supplied: string | undefined): boolean {
  if (!supplied) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(supplied, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
