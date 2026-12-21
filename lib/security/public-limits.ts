/**
 * The per-address abuse ceilings for the open internet doors (D-510).
 * bookingSubmit: 10 submits in 10 minutes.
 * quoteAnswer: 10 accept or decline presses in 10 minutes.
 * loginAttempt: 30 sign-in submits in 10 minutes. This sits above the existing
 * 20-failure address lockout, so that lockout stays the tighter failure rule.
 * websiteForm: 10 public form messages in 10 minutes.
 */
export type PublicAbuseKind =
  | "bookingSubmit"
  | "quoteAnswer"
  | "loginAttempt"
  | "websiteForm";

export const PUBLIC_ABUSE_LIMITS = {
  bookingSubmit: { scope: "public-booking-submit", limit: 10, windowSeconds: 10 * 60 },
  quoteAnswer: { scope: "public-quote-answer", limit: 10, windowSeconds: 10 * 60 },
  loginAttempt: { scope: "public-login", limit: 30, windowSeconds: 10 * 60 },
  websiteForm: { scope: "public-website-form", limit: 10, windowSeconds: 10 * 60 },
} as const;

/** Small extra wait for repeated password failures on one email (D-510). */
export const LOGIN_FAILURE_DELAY = {
  firstMs: 100,
  stepMs: 100,
  maxMs: 1000,
} as const;

export function loginFailureDelayMs(failureCount: number): number {
  const count = Number.isFinite(failureCount) ? Math.trunc(failureCount) : 0;
  if (count <= 0) return 0;
  return Math.min(
    LOGIN_FAILURE_DELAY.maxMs,
    LOGIN_FAILURE_DELAY.firstMs + (count - 1) * LOGIN_FAILURE_DELAY.stepMs,
  );
}

export function waitTimeText(seconds: number): string {
  const total = Math.max(1, Math.ceil(seconds));
  if (total < 60) return `${total} ${total === 1 ? "second" : "seconds"}`;
  const minutes = Math.ceil(total / 60);
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}

export function abuseLimitMessage(seconds: number): string {
  return `You are doing that too quickly. Try again in ${waitTimeText(seconds)}.`;
}

export const ABUSE_STORE_ERROR = "This is not available right now. Try again in a minute.";

export async function waitForLoginDelay(failureCount: number): Promise<number> {
  const delayMs = loginFailureDelayMs(failureCount);
  if (delayMs > 0) {
    await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
  }
  return delayMs;
}
