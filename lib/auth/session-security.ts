import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { getServerSupabase } from "@/lib/supabase/server";
import { sessionIdFromAccessToken } from "./session-claims";

export {
  SESSION_MAX_AGE_SECONDS,
  sessionCookieOptions,
  sessionIdFromAccessToken,
} from "./session-claims";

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
export async function currentSessionId(): Promise<string | null> {
  const supabase = await getServerSupabase();
  if (!supabase) return null;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return sessionIdFromAccessToken(session?.access_token);
}

export async function isSessionActive(
  userId: string,
  sessionId: string,
  admin: SupabaseClient | null = getAdminSupabase(),
): Promise<boolean> {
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
