import "server-only";

import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { cache } from "react";
import {
  SESSION_MAX_AGE_SECONDS,
  sessionCookieOptions,
} from "@/lib/auth/session-security";
import { supabaseAnonKey, supabaseUrl } from "./config";

/**
 * Request-scoped Supabase client that carries the signed-in user's session, so
 * every query runs under that user's RLS policies. Server components, server
 * actions and route handlers all use this, never the service role.
 *
 * React `cache()` gives one client per request. The layout, the page and every
 * helper then share it instead of building a second client for the same
 * cookies, so a page makes no more clients than it needs.
 */
export const getServerSupabase = cache(createServerSupabase);

async function createServerSupabase(): Promise<SupabaseClient | null> {
  if (!supabaseUrl || !supabaseAnonKey) return null;

  const cookieStore = await cookies();

  return createServerClient(supabaseUrl, supabaseAnonKey, {
    // SEC-101. The default pair is readable by script and lives 400 days.
    cookieOptions: sessionCookieOptions(),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            // @supabase/ssr 0.12.7 always writes its own 400 day maxAge, so the
            // life is clamped here on every write. A removal keeps maxAge 0.
            cookieStore.set(name, value, {
              ...options,
              ...sessionCookieOptions(),
              maxAge: options?.maxAge === 0 ? 0 : SESSION_MAX_AGE_SECONDS,
            });
          }
        } catch {
          // Called from a server component, where cookies are read-only.
          // Session refresh is handled by middleware instead.
        }
      },
    },
  });
}
