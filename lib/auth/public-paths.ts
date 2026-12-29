/**
 * Pages that render without a session. The proxy skips Auth for these paths, so
 * a visitor never waits on a token check to see the sign-in form or a public
 * link. The list is deliberately short: a protected page that lands here would
 * lose its revoked-session check, so a new entry needs a page that reads no
 * session at all.
 */
export const SESSION_FREE_PATHS = [
  "/login",
  "/i",
  "/s",
  "/q",
  "/c",
  "/f",
  "/book",
  "/manage",
  "/booking",
  "/api/calendar",
  "/client-preview",
] as const;

export function isSessionFreePath(pathname: string): boolean {
  return SESSION_FREE_PATHS.some(
    (base) => pathname === base || pathname.startsWith(`${base}/`),
  );
}

/** Every other path keeps the one revoked-session check. */
export function sessionIsChecked(pathname: string): boolean {
  return !isSessionFreePath(pathname);
}
