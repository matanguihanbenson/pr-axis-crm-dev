import "server-only";

import { getServerSupabase } from "@/lib/supabase/server";

/** Session facts an OAuth route needs, without a redirect. Null when signed out. */
export type OAuthSession = {
  userId: string;
  role: string;
  tenantId: string | null;
  email: string;
};

export async function getOAuthSession(): Promise<OAuthSession | null> {
  const supabase = await getServerSupabase();
  if (!supabase) return null;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, tenant_id, email")
    .eq("id", user.id)
    .maybeSingle<{ role: string; tenant_id: string | null; email: string }>();

  if (!profile) return null;

  return {
    userId: user.id,
    role: profile.role,
    tenantId: profile.tenant_id,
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
