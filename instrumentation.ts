/**
 * Runs once when the server process starts. A missing Turnstile key pair is
 * reported here, so an operator learns that the CAPTCHA is off before the first
 * sign-in is refused rather than after.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // A build loads this file but has no server to warn about.
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { reportTurnstileConfiguration } = await import("./lib/auth/turnstile");
  await reportTurnstileConfiguration();
}
