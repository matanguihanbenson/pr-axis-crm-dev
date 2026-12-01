import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ERROR_CATALOG } from "@/lib/errors/codes";
import { createRateLimiter } from "@/lib/utils/rate-limit";

/**
 * Refreshes the Supabase session cookie on every navigation so a server
 * component never reads an expired token. It makes no access decisions: those
 * live in lib/auth/session.ts and in RLS.
 */
const clientPreviewLimiter = createRateLimiter(60, 60_000);

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // A preview is public and uses no session, so it never waits on Auth. The
  // slug is the only throttle key; the token is never used as a lookup key.
  if (pathname.startsWith("/client-preview/")) {
    const slug = pathname.split("/")[2] ?? "";
    if (clientPreviewLimiter(slug)) {
      return NextResponse.json(
        { code: "CRM_RATE_LIMITED", message: ERROR_CATALOG.CRM_RATE_LIMITED.messageUser },
        { status: 429 },
      );
    }
    return NextResponse.next({ request });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return NextResponse.next({ request });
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
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
