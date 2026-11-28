import { timingSafeEqual } from "node:crypto";

/** Constant-time key comparison, so the header check leaks no timing signal. */
export function n8nKeyMatches(provided: string | null, expected: string | null | undefined): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
