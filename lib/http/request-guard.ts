import { timingSafeEqual } from "node:crypto";
import { createRateLimiter } from "@/lib/utils/rate-limit";

/**
 * One refusal shape for every public route: a size cap, a time limit, a keyed
 * rate limit and a constant time secret check. A route that hand-rolls any of
 * these four is a second way to do it, so it uses this module instead.
 */

export type RefusalReason =
  | "unauthorized"
  | "too_large"
  | "length_required"
  | "rate_limited"
  | "timeout"
  | "body_unreadable"
  | "store_failed";

export type RequestRefusal = {
  reason: RefusalReason;
  status: number;
  code:
    | "CRM_UNAUTHORIZED"
    | "CRM_PAYLOAD_TOO_LARGE"
    | "CRM_RATE_LIMITED"
    | "CRM_REQUEST_TIMEOUT"
    | "CRM_VALIDATION_FAILED"
    | "CRM_CONFIG_MISSING";
  message: string;
  retryAfterSeconds?: number;
};

export type RequestGuardSecret = {
  header: string;
  /** A function defers the read until the cheap checks have passed. */
  expected: string | null | undefined | (() => Promise<string | null | undefined>);
};

export type RequestGuardOptions = {
  maxBytes: number;
  timeoutMs: number;
  limit?: { key: string; limit: number; windowMs: number };
  secret?: RequestGuardSecret;
  onRefuse?: (refusal: RequestRefusal) => void | Promise<void>;
};

export type GuardedRequest =
  | { ok: true; text: string; json: unknown }
  | { ok: false; refusal: RequestRefusal };

const REFUSALS: Record<RefusalReason, Omit<RequestRefusal, "reason">> = {
  unauthorized: {
    status: 401,
    code: "CRM_UNAUTHORIZED",
    message: "The request could not be verified.",
  },
  too_large: {
    status: 413,
    code: "CRM_PAYLOAD_TOO_LARGE",
    message: "That request was too large and was not processed.",
  },
  length_required: {
    status: 411,
    code: "CRM_PAYLOAD_TOO_LARGE",
    message: "That request did not declare its size and was not processed.",
  },
  rate_limited: {
    status: 429,
    code: "CRM_RATE_LIMITED",
    message: "You are doing that too quickly. Wait a moment and try again.",
    retryAfterSeconds: 60,
  },
  timeout: {
    status: 408,
    code: "CRM_REQUEST_TIMEOUT",
    message: "That took too long and was stopped.",
  },
  body_unreadable: {
    status: 400,
    code: "CRM_VALIDATION_FAILED",
    message: "The request body could not be read.",
  },
  store_failed: {
    status: 503,
    code: "CRM_CONFIG_MISSING",
    message: "This service is not available right now.",
  },
};

/** One plain refusal, shared by the guard and the route precheck. */
export function buildRefusal(reason: RefusalReason): RequestRefusal {
  return { reason, ...REFUSALS[reason] };
}

/**
 * One counter per budget, held for the process. Creating a limiter per call
 * would reset the window on every request and guard nothing.
 */
const limiters = new Map<string, (key: string) => boolean>();

function limiterFor(limit: number, windowMs: number): (key: string) => boolean {
  const id = `${limit}:${windowMs}`;
  const existing = limiters.get(id);
  if (existing) return existing;
  const created = createRateLimiter(limit, windowMs);
  limiters.set(id, created);
  return created;
}

/**
 * One process-local burst counter, used where no request is available, such as
 * a server action or a redirect. The durable store in `lib/db/request-attempts`
 * is the control for public routes; this only stops a flood reaching it.
 */
export function countKeyed(
  limit: number,
  windowMs: number,
  key: string,
): boolean {
  return limiterFor(limit, windowMs)(key);
}

/** Constant time compare, so the header check leaks no timing signal. */
export function secretsMatch(
  provided: string | null,
  expected: string | null | undefined,
): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function refuse(
  reason: RefusalReason,
  onRefuse: RequestGuardOptions["onRefuse"],
): Promise<GuardedRequest> {
  const refusal: RequestRefusal = { reason, ...REFUSALS[reason] };
  await onRefuse?.(refusal);
  return { ok: false, refusal };
}

type BodyResult =
  | { ok: true; text: string }
  | { ok: false; reason: "too_large" | "timeout" | "body_unreadable" };

async function readBody(
  request: Request,
  maxBytes: number,
  timeoutMs: number,
): Promise<BodyResult> {
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, reason: "too_large" };
  }
  if (!request.body) return { ok: true, text: "" };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  let expired = false;

  // A wall clock on the whole read, not a timeout on each chunk: a body that
  // arrives one byte at a time never trips a per-read timer, so the read is
  // raced against one deadline and the stream is cancelled when it passes.
  let expire: (() => void) | null = null;
  const deadline = new Promise<never>((_, reject) => {
    expire = () => {
      expired = true;
      void reader.cancel();
      reject(new Error("request_guard_timeout"));
    };
  });
  const timer = setTimeout(() => expire?.(), timeoutMs);

  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), deadline]);
      if (expired) return { ok: false, reason: "timeout" };
      if (done) break;
      received += value.byteLength;
      if (received > maxBytes) {
        void reader.cancel();
        return { ok: false, reason: "too_large" };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, reason: expired ? "timeout" : "body_unreadable" };
  } finally {
    clearTimeout(timer);
  }

  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(bytes) };
}

/**
 * Apply the four checks in cost order: declared size, then the rate limit, then
 * the secret, then the body read. A flood is refused before any secret lookup
 * or parse, and every refusal is handed to `onRefuse` so the caller can count
 * it in the health log.
 */
export async function guardRequest(
  request: Request,
  options: RequestGuardOptions,
): Promise<GuardedRequest> {
  if (request.body && options.maxBytes <= 0) {
    return refuse("too_large", options.onRefuse);
  }

  if (options.limit) {
    const limited = limiterFor(options.limit.limit, options.limit.windowMs);
    if (limited(options.limit.key)) {
      return refuse("rate_limited", options.onRefuse);
    }
  }

  if (options.secret) {
    const expected =
      typeof options.secret.expected === "function"
        ? await options.secret.expected()
        : options.secret.expected;
    if (!secretsMatch(request.headers.get(options.secret.header), expected)) {
      return refuse("unauthorized", options.onRefuse);
    }
  }

  const body = await readBody(request, options.maxBytes, options.timeoutMs);
  if (!body.ok) return refuse(body.reason, options.onRefuse);

  let json: unknown = null;
  if (body.text) {
    try {
      json = JSON.parse(body.text);
    } catch {
      json = null;
    }
  }

  return { ok: true, text: body.text, json };
}
