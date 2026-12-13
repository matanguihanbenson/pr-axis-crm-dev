/**
 * SEC-101. The pure session facts: how long the cookie lives, the flags it
 * carries, and which session a token names. Kept free of imports so the proxy,
 * the server client and the session loaders all read one answer.
 */
export const SESSION_MAX_AGE_SECONDS = 12 * 60 * 60;

export function sessionCookieOptions() {
  return {
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}

/**
 * Supabase puts the session id that issued the token in the `session_id` claim.
 * A token without it cannot be tied to a stored session, so it is treated as
 * inactive rather than trusted.
 */
export function sessionIdFromAccessToken(token: string | null | undefined): string | null {
  if (!token) return null;
  const part = token.split(".")[1];
  if (!part) return null;

  try {
    const payload = JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as {
      session_id?: unknown;
    };
    return typeof payload.session_id === "string" ? payload.session_id : null;
  } catch {
    return null;
  }
}
