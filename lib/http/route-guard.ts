import {
  buildRefusal,
  type RequestRefusal,
} from "@/lib/http/request-guard";
import { resolveTrustedAddress } from "@/lib/http/client-address";
import {
  recordRequestAttempt,
  type RequestAttempt,
} from "@/lib/db/request-attempts";
import type { Result } from "@/lib/db/result";

/**
 * The check that runs at the edge, before the runtime reads a body (SEC-301,
 * SEC-302, SEC-304, audit/run-3). A route in this table must declare its size,
 * and the count is durable and keyed on an address the host sets. The guard in
 * `lib/http/request-guard.ts` then applies the same rules to the body it reads,
 * so a request is refused before any secret lookup, parse, or tenant read.
 *
 * The body is not read here: Next.js hands the handler a buffered body on some
 * hosts. What this can stop is the declared size, a chunked body, and volume.
 * A drip of a correctly declared body is stopped by the host socket timeout,
 * not here; the route guard's wall clock stops it once the handler runs.
 */
export type GuardedRoute = {
  scope: string;
  match: RegExp;
  methods: readonly string[];
  maxBytes: number;
  limit: number;
  windowSeconds: number;
  /** Some budgets are per path segment, such as the client preview slug. */
  keyFromPath?: (pathname: string) => string;
};

export const GUARDED_ROUTES: readonly GuardedRoute[] = [
  {
    scope: "n8n-trigger",
    match: /^\/api\/n8n\/trigger\/?$/,
    methods: ["POST"],
    maxBytes: 16 * 1024,
    limit: 120,
    windowSeconds: 60,
  },
  {
    scope: "n8n-log",
    match: /^\/api\/n8n\/log\/?$/,
    methods: ["POST"],
    maxBytes: 64 * 1024,
    limit: 120,
    windowSeconds: 60,
  },
  {
    scope: "resend-test",
    match: /^\/api\/admin\/resend\/test\/?$/,
    methods: ["POST"],
    maxBytes: 8 * 1024,
    limit: 10,
    windowSeconds: 60,
  },
  {
    scope: "n8n-test",
    match: /^\/api\/admin\/n8n\/test\/?$/,
    methods: ["POST"],
    maxBytes: 8 * 1024,
    limit: 10,
    windowSeconds: 60,
  },
  {
    scope: "n8n-key-test",
    match: /^\/api\/admin\/n8n\/test-key\/?$/,
    methods: ["POST"],
    maxBytes: 8 * 1024,
    limit: 10,
    windowSeconds: 60,
  },
  {
    scope: "provider-apps-test",
    match: /^\/api\/admin\/provider-apps\/test\/?$/,
    methods: ["POST"],
    maxBytes: 8 * 1024,
    limit: 10,
    windowSeconds: 60,
  },
  {
    scope: "booking-queue",
    match: /^\/api\/booking\/queue\/?$/,
    methods: ["POST"],
    maxBytes: 4 * 1024,
    limit: 20,
    windowSeconds: 60,
  },
  {
    scope: "telephony",
    match: /^\/api\/webhooks\/telephony\/?$/,
    methods: ["POST"],
    maxBytes: 16 * 1024,
    limit: 60,
    windowSeconds: 60,
  },
  {
    scope: "oauth-whatsapp-start",
    match: /^\/api\/oauth\/whatsapp\/start\/?$/,
    methods: ["POST"],
    maxBytes: 4 * 1024,
    limit: 20,
    windowSeconds: 60 * 60,
  },
  {
    scope: "oauth-whatsapp-exchange",
    match: /^\/api\/oauth\/whatsapp\/exchange\/?$/,
    methods: ["POST"],
    maxBytes: 8 * 1024,
    limit: 10,
    windowSeconds: 60,
  },
  {
    scope: "oauth-manual",
    match: /^\/api\/oauth\/[^/]+\/manual\/?$/,
    methods: ["POST"],
    maxBytes: 16 * 1024,
    limit: 20,
    windowSeconds: 60 * 60,
  },
  {
    scope: "oauth-start",
    match: /^\/api\/oauth\/[^/]+\/start\/?$/,
    methods: ["GET"],
    maxBytes: 0,
    limit: 20,
    windowSeconds: 60 * 60,
  },
  {
    scope: "oauth-callback",
    match: /^\/api\/oauth\/[^/]+\/callback\/?$/,
    methods: ["GET"],
    maxBytes: 0,
    limit: 10,
    windowSeconds: 60,
  },
  {
    scope: "client-preview",
    match: /^\/client-preview\//,
    methods: ["GET"],
    maxBytes: 0,
    limit: 60,
    windowSeconds: 60,
    keyFromPath: (pathname) => pathname.split("/")[2] ?? "",
  },
  {
    scope: "health-digest",
    match: /^\/api\/cron\/health-digest\/?$/,
    methods: ["POST"],
    maxBytes: 2 * 1024,
    limit: 10,
    windowSeconds: 60,
  },
];

export function guardedRouteFor(
  pathname: string,
  method: string,
): GuardedRoute | null {
  const upper = method.toUpperCase();
  return (
    GUARDED_ROUTES.find(
      (route) => route.methods.includes(upper) && route.match.test(pathname),
    ) ?? null
  );
}

export type PrecheckResult =
  | { ok: true; route: GuardedRoute | null }
  | { ok: false; refusal: RequestRefusal };

type Recorder = (
  scope: string,
  key: string,
  limit: number,
  windowSeconds: number,
) => Promise<Result<RequestAttempt>>;

/**
 * A POST must declare its size. A chunked body has no declared size, so it is
 * refused at arrival instead of being buffered first. A body under the cap is
 * still read through `guardRequest`, which caps the actual bytes.
 */
export async function precheckGuardedRoute(
  headers: Headers,
  method: string,
  pathname: string,
  record: Recorder = recordRequestAttempt,
): Promise<PrecheckResult> {
  const route = guardedRouteFor(pathname, method);
  if (!route) return { ok: true, route: null };

  if (route.methods.includes("POST")) {
    if (/\bchunked\b/i.test(headers.get("transfer-encoding") ?? "")) {
      return { ok: false, refusal: buildRefusal("length_required") };
    }
    const declared = headers.get("content-length");
    if (declared === null || declared.trim() === "") {
      return { ok: false, refusal: buildRefusal("length_required") };
    }
    const length = Number(declared);
    if (!Number.isFinite(length) || length < 0) {
      return { ok: false, refusal: buildRefusal("length_required") };
    }
    if (length > route.maxBytes) {
      return { ok: false, refusal: buildRefusal("too_large") };
    }
  }

  const address = resolveTrustedAddress(headers);
  const suffix = route.keyFromPath?.(pathname) ?? "";
  const key = suffix ? `${address}:${suffix}` : address;
  const attempt = await record(route.scope, key, route.limit, route.windowSeconds);
  if (!attempt.ok) return { ok: false, refusal: buildRefusal("store_failed") };
  if (!attempt.data.allowed) return { ok: false, refusal: buildRefusal("rate_limited") };

  return { ok: true, route };
}
