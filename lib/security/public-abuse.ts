import "server-only";

import { recordRequestAttempt } from "@/lib/db/request-attempts";
import {
  ABUSE_STORE_ERROR,
  PUBLIC_ABUSE_LIMITS,
  abuseLimitMessage,
  type PublicAbuseKind,
} from "./public-limits";

/**
 * Counts one open-door action per address in the durable request store. A
 * refusal names only the wait, never the record, and a store that cannot count
 * refuses the action.
 */
export type PublicAbuseDecision =
  | { ok: true }
  | { ok: false; error: string; retryAfterSeconds: number };

export async function enforcePublicAbuseLimit(
  kind: PublicAbuseKind,
  ip: string,
): Promise<PublicAbuseDecision> {
  const rule = PUBLIC_ABUSE_LIMITS[kind];
  const key = ip.trim() || "unknown";
  const attempt = await recordRequestAttempt(
    rule.scope,
    key,
    rule.limit,
    rule.windowSeconds,
  );
  if (!attempt.ok) {
    return { ok: false, error: ABUSE_STORE_ERROR, retryAfterSeconds: 60 };
  }
  if (!attempt.data.allowed) {
    const retryAfterSeconds =
      attempt.data.retryAfterSeconds > 0
        ? attempt.data.retryAfterSeconds
        : rule.windowSeconds;
    return {
      ok: false,
      error: abuseLimitMessage(retryAfterSeconds),
      retryAfterSeconds,
    };
  }
  return { ok: true };
}
