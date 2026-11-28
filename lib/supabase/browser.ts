"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAnonKey, supabaseUrl } from "./config";

let browserClient: SupabaseClient | null = null;

/**
 * The only browser Supabase client in the app. Returns null when the public
 * environment variables are missing, so screens can show the setup error
 * instead of crashing.
 */
export function getBrowserSupabase(): SupabaseClient | null {
  if (!supabaseUrl || !supabaseAnonKey) return null;
  browserClient ??= createBrowserClient(supabaseUrl, supabaseAnonKey);
  return browserClient;
}
