import {
  buildRefusal,
  countKeyed,
  type RequestRefusal,
} from "@/lib/http/request-guard";

/**
 * The four checks for a server action. An action receives arguments, not a
 * Request, so it cannot use `guardRequest` and cannot read a forwarded header.
 * The action has already proved the session before it calls this helper, so
 * the session is the secret check. This adds the other three: a size cap on the
 * serialised arguments, a keyed burst limit on the member id, and a wall clock
 * on the work. The durable limit for a public route lives in the proxy precheck;
 * an action is behind a session, so its key is trusted and in-process.
 */
export type ActionGuardOptions = {
  scope: string;
  /** A value the action trusts, such as the member id. Never a header. */
  key: string;
  limit: number;
  windowMs: number;
  maxBytes: number;
  payload: unknown;
  timeoutMs?: number;
};

export type ActionGuardResult<T> =
  | { ok: true; value: T }
  | { ok: false; refusal: RequestRefusal };

const TIMED_OUT = Symbol("action_guard_timeout");

export async function guardAction<T>(
  options: ActionGuardOptions,
  run: () => Promise<T>,
): Promise<ActionGuardResult<T>> {
  let serialised: string;
  try {
    serialised = JSON.stringify(options.payload ?? null);
  } catch {
    return { ok: false, refusal: buildRefusal("body_unreadable") };
  }

  if (Buffer.byteLength(serialised, "utf8") > options.maxBytes) {
    return { ok: false, refusal: buildRefusal("too_large") };
  }

  if (countKeyed(options.limit, options.windowMs, `${options.scope}:${options.key}`)) {
    return { ok: false, refusal: buildRefusal("rate_limited") };
  }

  if (!options.timeoutMs) {
    return { ok: true, value: await run() };
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), options.timeoutMs);
  });

  try {
    const raced = await Promise.race([run(), deadline]);
    if (raced === TIMED_OUT) return { ok: false, refusal: buildRefusal("timeout") };
    return { ok: true, value: raced as T };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
