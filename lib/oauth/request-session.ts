import "server-only";

import { getServerSupabase } from "@/lib/supabase/server";

/** Session facts an OAuth route needs, without a redirect. Null when signed out. */
export type OAuthSession = {
  userId: string;
  role: string;
  tenantId: string | null;
  email: string;
};

/**
 * The client role and tenant come from the membership the database resolves as
 * active, so a user who owns one business and works in another connects the
 * integration to the business on screen, not their home tenant.
 */
export async function getOAuthSession(): Promise<OAuthSession | null> {
  const supabase = await getServerSupabase();
  if (!supabase) return null;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: profile }, memberships] = await Promise.all([
    supabase
      .from("profiles")
      .select("role, email")
      .eq("id", user.id)
      .maybeSingle<{ role: string; email: string }>(),
    supabase.rpc("list_my_tenants"),
  ]);

  if (!profile) return null;

  const rows =
    (memberships.data as
      | Array<{ tenant_id: string; role: string; is_active: boolean }>
      | null) ?? [];
  const active = rows.find((row) => row.is_active);

  return {
    userId: user.id,
    role: active?.role ?? profile.role,
    tenantId: active?.tenant_id ?? null,
    email: user.email ?? profile.email,
  };
}

/** A same-origin relative path, never an open redirect. */
export function safeReturnTo(value: string | null, fallback: string): string {
  if (!value) return fallback;
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  return value;
}

export function appendQuery(path: string, key: string, value: string): string {
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
}
