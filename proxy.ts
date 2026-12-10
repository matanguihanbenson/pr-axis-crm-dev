import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { resolveClientIp } from "@/lib/auth/client-ip";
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
import { createRateLimiter } from "@/lib/utils/rate-limit";

/**
 * Refreshes the Supabase session cookie on every navigation so a server
 * component never reads an expired token, and stamps each request with a fresh
 * Content Security Policy nonce. It makes no access decisions: those live in
 * lib/auth/session.ts and in RLS.
 */
const clientPreviewLimiter = createRateLimiter(60, 60_000);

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

  // The public booking page render is expensive: it reads the tenant, the
  // feature flags and every live booking. One address gets a durable budget
  // per slug, held in the database so a deploy does not reset it. A store that
  // cannot count refuses the page, because the render is the costly part.
  if (request.method === "GET" && pathname.startsWith("/booking/")) {
    const slug = pathname.split("/")[2] ?? "";
    const ip = resolveClientIp(request.headers);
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
    const hasSession = request.cookies.getAll().some(({ name }) => name.startsWith("sb-"));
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

  // A preview is public and uses no session, so it never waits on Auth. The
  // slug is the only throttle key; the token is never used as a lookup key.
  if (pathname.startsWith("/client-preview/")) {
    const slug = pathname.split("/")[2] ?? "";
    if (clientPreviewLimiter(slug)) {
      const limited = NextResponse.json(
        { code: "CRM_RATE_LIMITED", message: ERROR_CATALOG.CRM_RATE_LIMITED.messageUser },
        { status: 429 },
      );
      return withPolicy(limited, contentSecurityPolicy);
    }
    return withPolicy(NextResponse.next({ request }), contentSecurityPolicy);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return withPolicy(NextResponse.next({ request }), contentSecurityPolicy);
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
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
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  await supabase.auth.getUser();

  // The cookie refresh rebuilds the response, so the policy is set last.
  return withPolicy(response, contentSecurityPolicy);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
