import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Profile } from "@/lib/db/types";
import { AppError } from "@/lib/errors";
import { getServerSupabase } from "@/lib/supabase/server";
import { getAdminSession, type AdminSession } from "./session";

export type AdminContext = { session: AdminSession; supabase: SupabaseClient };

/** The session and the request-scoped client every admin action starts from. */
export async function requireAdminContext(): Promise<AdminContext> {
  const session = await getAdminSession();
  if (!session.ok) throw session.error;
  const supabase = await getServerSupabase();
  if (!supabase) throw new AppError("CRM_CONFIG_MISSING");
  return { session: session.data, supabase };
}

/**
 * The same check for a route handler, without a redirect. A signed-out caller
 * is a refusal (CRM_UNAUTHORIZED), not a navigation, so an API route answers a
 * status and writes no failure that belongs to a real workflow.
 */
export async function requireAdminRequest(): Promise<AdminContext> {
  const supabase = await getServerSupabase();
  if (!supabase) throw new AppError("CRM_CONFIG_MISSING");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new AppError("CRM_UNAUTHORIZED", { detail: { reason: "No session" } });
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle<Profile>();

  if (error || !profile) {
    throw new AppError("CRM_UNAUTHORIZED", {
      detail: { reason: error?.message ?? "No profile", userId: user.id },
    });
  }

  if (profile.role !== "praxis_admin") {
    throw new AppError("CRM_UNAUTHORIZED", {
      detail: { reason: "Role cannot read admin health", role: profile.role, userId: user.id },
    });
  }

  return {
    session: { userId: user.id, email: user.email ?? profile.email, profile },
    supabase,
  };
}
