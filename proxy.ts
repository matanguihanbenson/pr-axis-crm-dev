import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { resolveTrustedAddress } from "@/lib/http/client-address";
import { precheckGuardedRoute } from "@/lib/http/route-guard";
import { refusalHealthLogger } from "@/lib/http/refusal-log";
import {
  isSessionActive,
  SESSION_MAX_AGE_SECONDS,
  sessionCookieOptions,
} from "@/lib/auth/session-security";
import { hasSessionCookie } from "@/lib/auth/session-cookie";
import { isSessionFreePath } from "@/lib/auth/public-paths";
import {
  BOOKING_PAGE_LIMIT,
  BOOKING_PAGE_WINDOW_SECONDS,
  recordBookingPageView,
} from "@/lib/db/booking-page-views";
import { AppError } from "@/lib/errors";
import { ERROR_CATALOG } from "@/lib/errors/codes";
import { logHealthEvent } from "@/lib/errors/log";
import { buildContentSecurityPolicy } from "@/lib/security/csp";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * Refreshes the Supabase session cookie on every protected navigation so a
 * server component never reads an expired token, and stamps each request with
 * a fresh Content Security Policy nonce. It makes no access decisions: those
 * live in lib/auth/session.ts and in RLS.
 *
 * Public pages that read no session (the list in lib/auth/public-paths.ts)
 * leave here before Auth, so the sign-in form and a customer's links never wait
 * on a token check. One `getClaims()` call answers both questions the protected
 * path used to ask with `getUser()` and `getSession()`: who is signed in, and
 * which session issued the token.
 */

function withPolicy(response: NextResponse, policy: string): NextResponse {
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // A new nonce per request is what replaces 'unsafe-inline' for scripts.
  // Next.js reads it from the request's CSP header and stamps its own inline
  // scripts with it, so the response carries the same policy.
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const supabaseOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL
    ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin
    : "https://*.supabase.co";
  const contentSecurityPolicy = buildContentSecurityPolicy({
    nonce,
    isDevelopment: process.env.NODE_ENV !== "production",
    supabaseOrigin,
  });
  request.headers.set("x-nonce", nonce);
  request.headers.set("Content-Security-Policy", contentSecurityPolicy);

  // SEC-301, SEC-302, SEC-304. The guard that runs before any body is read: a
  // protected route must declare a size under its cap, a chunked body is
  // refused, and the count is durable and keyed on an address the host sets.
  // A route not in the table is not touched.
  const precheck = await precheckGuardedRoute(request.headers, request.method, pathname);
  if (!precheck.ok) {
    await refusalHealthLogger({ route: pathname })(precheck.refusal);
    const limited = NextResponse.json(
      { code: precheck.refusal.code, message: precheck.refusal.message },
      { status: precheck.refusal.status },
    );
    if (precheck.refusal.retryAfterSeconds) {
      limited.headers.set("Retry-After", String(precheck.refusal.retryAfterSeconds));
    }
    return withPolicy(limited, contentSecurityPolicy);
  }

  // The public booking page render is expensive: it reads the tenant, the
  // feature flags and every live booking. One address gets a durable budget
  // per slug, held in the database so a deploy does not reset it. A store that
  // cannot count refuses the page, because the render is the costly part.
  if (request.method === "GET" && pathname.startsWith("/booking/")) {
    const slug = pathname.split("/")[2] ?? "";
    const ip = resolveTrustedAddress(request.headers);
    const view = await recordBookingPageView(ip, slug);
    if (!view.ok) {
      console.error("[booking_page_limit_read_failed]", view.error.code, view.error.message);
    }
    if (view.ok && !view.data.allowed) {
      // One merged health row, so the owner can count refusals in Admin, Health
      // without a new screen. It names the key and the spent budget. A store
      // failure is a different fault and is not counted as a flood.
      await logHealthEvent(
        getAdminSupabase(),
        new AppError("CRM_RATE_LIMITED", {
          detail: {
            scope: "booking_page",
            slug,
            ip,
            windowSeconds: BOOKING_PAGE_WINDOW_SECONDS,
            limit: BOOKING_PAGE_LIMIT,
            used: view.data.count,
          },
        }),
        { module: "booking" },
      );
    }
    if (!view.ok || !view.data.allowed) {
      const limited = NextResponse.json(
        { code: "CRM_RATE_LIMITED", message: ERROR_CATALOG.CRM_RATE_LIMITED.messageUser },
        { status: 429 },
      );
      return withPolicy(limited, contentSecurityPolicy);
    }

    const response = NextResponse.next({ request });
    // Only the plain page document may be shared: not a data read, not the
    // admin test banner, and not a request that carries a session cookie.
    const isDocument = !request.headers.get("rsc");
    const hasSession = hasSessionCookie(request.cookies.getAll());
    if (isDocument && !hasSession && !request.nextUrl.searchParams.has("test")) {
      // Fresh for 15 s, then served stale for up to 45 s while it refreshes, so
      // a booking status change shows within 60 s at the latest.
      response.headers.set(
        "Cache-Control",
        "public, max-age=0, s-maxage=15, stale-while-revalidate=45",
      );
    }
    return withPolicy(response, contentSecurityPolicy);
  }

  // A customer's own booking link is public and reads one appointment by its
  // token. The public-manage route budget above already limits one address to
  // 60 reads a minute across every token, so this branch only keeps the
  // response private.
  if (request.method === "GET" && pathname.startsWith("/manage/")) {
    const response = NextResponse.next({ request });
    response.headers.set("Cache-Control", "private, no-store");
    return withPolicy(response, contentSecurityPolicy);
  }

  // A preview is public and uses no session, so it never waits on Auth. The
  // slug and the address are the keys; the request is counted by the route
  // precheck above, before this branch.
  if (pathname.startsWith("/client-preview/")) {
    return withPolicy(NextResponse.next({ request }), contentSecurityPolicy);
  }

  if (isSessionFreePath(pathname)) {
    return withPolicy(NextResponse.next({ request }), contentSecurityPolicy);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return withPolicy(NextResponse.next({ request }), contentSecurityPolicy);
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    // SEC-101. Refreshes keep the httpOnly, secure, short-lived cookie pair.
    cookieOptions: sessionCookieOptions(),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          // @supabase/ssr 0.12.7 always writes its own 400 day maxAge, so the
          // life is clamped here on every refresh. A removal keeps maxAge 0.
          response.cookies.set(name, value, {
            ...options,
            ...sessionCookieOptions(),
            maxAge: options?.maxAge === 0 ? 0 : SESSION_MAX_AGE_SECONDS,
          });
        }
      },
    },
  });

  // One call returns the verified claims, including `sub` and the `session_id`
  // that issued the token.
  const { data: verified } = await supabase.auth.getClaims();
  const claims = verified?.claims;
  const userId = typeof claims?.sub === "string" ? claims.sub : null;
  const sessionId = typeof claims?.session_id === "string" ? claims.session_id : null;

  // SEC-101. A revoked session fails on this request, not when the cookie
  // expires. The session id must still belong to the same member. This is one
  // extra query on a protected request, and it is not skipped.
  if (userId) {
    if (!sessionId || !(await isSessionActive(userId, sessionId))) {
      const signedOut = NextResponse.redirect(new URL("/login", request.url));
      for (const cookie of request.cookies.getAll()) {
        if (cookie.name.startsWith("sb-")) signedOut.cookies.delete(cookie.name);
      }
      return withPolicy(signedOut, contentSecurityPolicy);
    }
  }

  // The cookie refresh rebuilds the response, so the policy is set last.
  return withPolicy(response, contentSecurityPolicy);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
