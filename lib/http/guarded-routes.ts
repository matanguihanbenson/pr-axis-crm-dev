/**
 * The route table for the arrival check (SEC-301, SEC-302, SEC-304). A path in
 * this table is guarded for every method, not only the method its handler
 * exports: a POST to a page route must not skip the size cap and the budget.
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
    scope: "cron-automations",
    match: /^\/api\/cron\/automations\/?$/,
    methods: ["GET", "POST"],
    maxBytes: 2 * 1024,
    limit: 30,
    windowSeconds: 60,
  },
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
    scope: "paymongo-webhook",
    match: /^\/api\/webhooks\/paymongo\/?$/,
    methods: ["POST"],
    maxBytes: 64 * 1024,
    limit: 120,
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
  {
    scope: "invoice-reminders",
    match: /^\/api\/cron\/invoice-reminders\/?$/,
    methods: ["GET", "POST"],
    maxBytes: 2 * 1024,
    limit: 10,
    windowSeconds: 60,
  },
  // Public token doors. The budget is keyed on the address alone, so rotating
  // the token in the path cannot buy a fresh budget, and every method spends
  // it so a POST to a read-only page cannot skip the guard.
  {
    scope: "public-invoice",
    match: /^\/i\/[^/]+\/?$/,
    methods: ["GET"],
    maxBytes: 0,
    limit: 60,
    windowSeconds: 60,
  },
  {
    scope: "public-statement",
    match: /^\/s\/[^/]+\/?$/,
    methods: ["GET"],
    maxBytes: 0,
    limit: 60,
    windowSeconds: 60,
  },
  {
    scope: "public-quote",
    match: /^\/q\/[^/]+\/?$/,
    methods: ["GET", "POST"],
    maxBytes: 4 * 1024,
    limit: 60,
    windowSeconds: 60,
  },
  {
    scope: "public-client",
    match: /^\/c\/[^/]+\/?$/,
    methods: ["GET"],
    maxBytes: 0,
    limit: 60,
    windowSeconds: 60,
  },
  {
    scope: "public-website-form",
    match: /^\/f\/[^/]+\/?$/,
    methods: ["GET", "POST"],
    maxBytes: 8 * 1024,
    limit: 20,
    windowSeconds: 60,
  },
  {
    scope: "public-manage",
    match: /^\/manage\/[^/]+\/?$/,
    methods: ["GET", "POST"],
    maxBytes: 2 * 1024,
    limit: 60,
    windowSeconds: 60,
  },
  {
    scope: "public-booking",
    match: /^\/booking\/[^/]+\/?$/,
    methods: ["GET", "POST"],
    maxBytes: 8 * 1024,
    limit: 60,
    windowSeconds: 60,
  },
];

/** A path match is enough: a route never leaves its own guard behind. */
export function guardedRouteFor(pathname: string): GuardedRoute | null {
  return GUARDED_ROUTES.find((route) => route.match.test(pathname)) ?? null;
}

export function routeCoversMethod(route: GuardedRoute, method: string): boolean {
  return route.methods.includes(method.toUpperCase());
}

/** A method the route does not export still carries a body it must declare. */
export function requestNeedsDeclaredSize(route: GuardedRoute, method: string): boolean {
  const upper = method.toUpperCase();
  if (routeCoversMethod(route, upper)) return upper === "POST";
  return upper !== "GET" && upper !== "HEAD" && upper !== "OPTIONS";
}

export type DeclaredSizeFailure = "length_required" | "too_large" | null;

/**
 * Check the declared size before the runtime buffers anything. A chunked body
 * has no declared size, so it is refused here and never read.
 */
export function checkDeclaredSize(
  route: GuardedRoute,
  method: string,
  headers: Headers,
): DeclaredSizeFailure {
  if (!requestNeedsDeclaredSize(route, method)) return null;

  if (/\bchunked\b/i.test(headers.get("transfer-encoding") ?? "")) return "length_required";
  const declared = headers.get("content-length");
  if (declared === null || declared.trim() === "") return "length_required";
  const length = Number(declared);
  if (!Number.isFinite(length) || length < 0) return "length_required";
  if (length > route.maxBytes) return "too_large";
  return null;
}
