import "server-only";

import { createHash, randomInt } from "node:crypto";

/**
 * A six digit access code. randomInt is the CSPRNG, and the padding keeps a
 * leading zero, so every code is six digits as the client types it.
 */
export function generateOnboardingCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/**
 * The code is only six digits, so the hash alone is not what stops guessing:
 * the rate limit is (three attempts, then a fifteen minute lock). The hash
 * exists so verification never compares the plain value.
 */
export function hashOnboardingCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

export function isOnboardingCodeFormat(value: string): boolean {
  return /^\d{6}$/.test(value);
}
