import "server-only";

import type { Result } from "@/lib/db/result";
import {
  readLoginAttemptState,
  recordLoginAttempt,
  type LoginAttemptCounts,
  type LoginAttemptState,
} from "./login-attempts";

/**
 * Sign-up spends the same durable store as sign-in (5 per email and 20 per IP
 * per 15 minutes) so the limit survives a redeploy and is shared across
 * instances without a second table. The prefix keeps the two key spaces apart:
 * a failed sign-in never spends a sign-up, and a sign-up never trips the
 * sign-in lockout or its CAPTCHA threshold.
 */
const SCOPE = "signup:";

export const SIGNUP_LOCK_MESSAGE = "Too many sign-up attempts. Try again in 15 minutes.";

function scoped(input: { email: string; ip: string }) {
  return { email: `${SCOPE}${input.email}`, ip: `${SCOPE}${input.ip}` };
}

export async function readSignupAttemptState(input: {
  email: string;
  ip: string;
}): Promise<Result<LoginAttemptState>> {
  return readLoginAttemptState(scoped(input));
}

export async function recordSignupAttempt(input: {
  email: string;
  ip: string;
}): Promise<Result<LoginAttemptCounts>> {
  return recordLoginAttempt(scoped(input));
}
