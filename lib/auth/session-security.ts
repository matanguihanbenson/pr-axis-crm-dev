import "server-only";

import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * SEC-101. The session cookie lives on the server only. Twelve hours covers one
 * long shift, and the proxy refreshes the cookie on every active request, so a
 * working member stays signed in while an idle one is signed out within a day.
 * Secure is off only for a local http dev server, never on a host.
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

/**
 * A revoked session leaves `auth.sessions` at once, but its access token stays
 * signed until it expires. Every request therefore checks that the token's
 * session row still exists and still belongs to the same member. The pair is
 * checked in one statement, so one member cannot keep another member's session
 * alive with their own user id.
 *
 * A store failure keeps the current behaviour instead of signing every member
 * out during a database fault. The check is a revocation check, not the login
 * lock, and an outage must not become a lockout.
 */
export async function isSessionActive(
  userId: string,
  sessionId: string,
): Promise<boolean> {
  const admin = getAdminSupabase();
  if (!admin) return true;

  const { data, error } = await admin.rpc("session_is_active", {
    p_user_id: userId,
    p_session_id: sessionId,
  });

  if (error) {
    console.error("[session_active_check_failed]", error.message);
    return true;
  }

  return data === true;
}
