import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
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
