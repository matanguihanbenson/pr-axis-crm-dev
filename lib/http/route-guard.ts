import { buildRefusal, type RequestRefusal } from "@/lib/http/request-guard";
import { resolveTrustedAddress } from "@/lib/http/client-address";
import {
  checkDeclaredSize,
  guardedRouteFor,
  requestNeedsDeclaredSize,
  type GuardedRoute,
} from "@/lib/http/guarded-routes";
import {
  recordRequestAttempt,
  type RequestAttempt,
} from "@/lib/db/request-attempts";
import type { Result } from "@/lib/db/result";

/**
 * The check that runs at the edge, before the runtime reads a body (SEC-301,
 * SEC-302, SEC-304, audit/run-3). A path in the table is guarded for every
 * method: the size check follows the body that arrives, not only the method the
 * handler happens to export, and the durable budget is spent on every request.
 * The guard in `lib/http/request-guard.ts` then applies the same rules to the
 * body it reads, so a request is refused before any secret lookup, parse, or
 * tenant read.
 *
 * The body is not read here: Next.js hands the handler a buffered body on some
 * hosts. What this can stop is the declared size, a chunked body, and volume.
 * A drip of a correctly declared body is stopped by the host socket timeout,
 * not here; the route guard's wall clock stops it once the handler runs.
 */
export type PrecheckResult =
  | { ok: true; route: GuardedRoute | null }
  | { ok: false; refusal: RequestRefusal };

type Recorder = (
  scope: string,
  key: string,
  limit: number,
  windowSeconds: number,
) => Promise<Result<RequestAttempt>>;

export async function precheckGuardedRoute(
  headers: Headers,
  method: string,
  pathname: string,
  record: Recorder = recordRequestAttempt,
): Promise<PrecheckResult> {
  const route = guardedRouteFor(pathname);
  if (!route) return { ok: true, route: null };

  // A method the route does not export is still a request to a guarded path.
  // It must declare its size when it carries a body, and it always spends the
  // budget, so a page route cannot be flooded through a method it never sees.
  if (requestNeedsDeclaredSize(route, method)) {
    const failure = checkDeclaredSize(route, method, headers);
    if (failure) return { ok: false, refusal: buildRefusal(failure) };
  }

  const address = resolveTrustedAddress(headers);
  const suffix = route.keyFromPath?.(pathname) ?? "";
  const key = suffix ? `${address}:${suffix}` : address;
  const attempt = await record(route.scope, key, route.limit, route.windowSeconds);
  if (!attempt.ok) return { ok: false, refusal: buildRefusal("store_failed") };
  if (!attempt.data.allowed) {
    const refusal = buildRefusal("rate_limited");
    const wait = attempt.data.retryAfterSeconds;
    if (Number.isFinite(wait) && wait > 0) refusal.retryAfterSeconds = wait;
    return { ok: false, refusal };
  }

  return { ok: true, route };
}
