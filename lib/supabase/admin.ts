import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./config";

let adminClient: SupabaseClient | null = null;

/**
 * Service-role client. Bypasses RLS, so it is used only for the write-back
 * endpoint, heartbeats, tenant provisioning and credential storage, always
 * behind an explicit access check. Never import this from a component.
 */
export function getAdminSupabase(): SupabaseClient | null {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return null;

  adminClient ??= createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return adminClient;
}
